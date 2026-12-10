"""File de téléchargement : un seul téléchargement à la fois, dans un thread de fond.

Pour chaque vidéo :
  1. métadonnées (titre, chaîne, durée, description) + miniature locale ;
  2. piste image H.264 (≤ MAX_HEIGHT) et piste audio AAC, en flux séparés
     (YouTube ne propose les hautes qualités qu'ainsi) ;
  3. assemblage sans réencodage avec ffmpeg -> video.mp4 (lisible par tous les navigateurs).
  Repli : flux « progressif » (image + son, 360p) si ffmpeg ou les flux séparés manquent.

Reprise : l'état est écrit dans state.json. Au redémarrage du serveur, les vidéos
« en attente » ou « en cours » sont remises dans la file. Une piste déjà terminée
(video.track.mp4 / audio.track.m4a) n'est pas retéléchargée.
"""

from __future__ import annotations

import logging
import os
import shutil
import subprocess
import threading
import urllib.request
from collections import deque
from pathlib import Path

from pytubefix import Stream, YouTube

from . import storage
from .config import MAX_HEIGHT

log = logging.getLogger("rembobine.downloader")

_lock = threading.Lock()
_queue: deque[str] = deque()
_current: str | None = None
_cancel: set[str] = set()
_worker: threading.Thread | None = None
_wake = threading.Event()


class Cancelled(Exception):
    pass


# --- API publique ----------------------------------------------------------------


def enqueue(video_id: str, *, front: bool = False) -> None:
    """Ajoute une vidéo à la file (sans effet si déjà téléchargée, en file ou en cours)."""
    if storage.media_path(video_id).is_file():
        storage.write_video_state(video_id, status="done", progress=1.0, error=None)
        return
    with _lock:
        _cancel.discard(video_id)
        if video_id == _current or video_id in _queue:
            return
        (_queue.appendleft if front else _queue.append)(video_id)
        storage.write_video_state(video_id, status="queued", progress=0.0, error=None, message="En attente")
    _ensure_worker()


def cancel(video_id: str) -> None:
    """Retire de la file, ou interrompt le téléchargement en cours."""
    with _lock:
        if video_id in _queue:
            _queue.remove(video_id)
        if video_id == _current:
            _cancel.add(video_id)


def snapshot() -> dict:
    with _lock:
        return {"current": _current, "waiting": list(_queue)}


def is_active(video_id: str) -> bool:
    with _lock:
        return video_id == _current or video_id in _queue


def recover() -> None:
    """Au démarrage : relance tout ce qui était en attente ou interrompu."""
    pending = []
    for vid in storage.list_video_ids():
        st = storage.read_video_state(vid)
        if st.get("status") in {"queued", "downloading"}:
            pending.append((st.get("updated_at") or "", vid))
    for _, vid in sorted(pending):
        enqueue(vid)
    if pending:
        log.info("Reprise de %d téléchargement(s)", len(pending))


# --- worker ----------------------------------------------------------------------


def _explain(exc: Exception) -> str:
    """Message lisible pour l'interface (le détail technique reste dans les logs)."""
    raw = str(exc) or exc.__class__.__name__
    low = raw.lower()
    if "age restricted" in low:
        return "Vidéo soumise à une limite d'âge : YouTube exige un compte connecté."
    if "detected as a bot" in low or "403" in low:
        return "YouTube bloque temporairement les téléchargements (trop de requêtes). Réessaie dans quelques heures."
    if "private" in low or "unavailable" in low:
        return "Vidéo privée ou indisponible."
    return raw


def _ensure_worker() -> None:
    global _worker
    with _lock:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_loop, name="rembobine-downloader", daemon=True)
            _worker.start()
    _wake.set()


def _loop() -> None:
    global _current
    while True:
        _wake.clear()  # avant de regarder la file : un ajout ultérieur nous réveillera forcément
        with _lock:
            _current = _queue.popleft() if _queue else None
            vid = _current
        if vid is None:
            _wake.wait()
            continue
        try:
            _download(vid)
        except Cancelled:
            _cleanup_parts(vid)
            if storage.video_exists(vid):
                storage.write_video_state(vid, status="idle", progress=0.0, message="Annulé", error=None)
        except Exception as exc:  # noqa: BLE001
            log.exception("Échec du téléchargement de %s", vid)
            if storage.video_exists(vid):
                storage.write_video_state(vid, status="error", error=_explain(exc), message=None)
        finally:
            with _lock:
                _cancel.discard(vid)
                _current = None


def _check_cancel(vid: str) -> None:
    if vid in _cancel:
        raise Cancelled()


def _height(s: Stream) -> int:
    try:
        return int((s.resolution or "0p").rstrip("p"))
    except ValueError:
        return 0


def _ffmpeg() -> str | None:
    return shutil.which("ffmpeg")


def _cleanup_parts(vid: str) -> None:
    d = storage.video_dir(vid)
    if d.is_dir():
        for p in d.glob("*.part"):
            p.unlink(missing_ok=True)


def _fetch(stream: Stream, d: Path, name: str) -> Path:
    """Télécharge dans name.part puis renomme : un fichier final présent = fichier complet."""
    final = d / name
    if final.is_file():
        return final
    part = d / f"{name}.part"
    part.unlink(missing_ok=True)
    written = stream.download(output_path=str(d), filename=part.name, skip_existing=False)
    os.replace(written or part, final)
    return final


def _save_thumbnail(yt: YouTube, d: Path) -> None:
    target = d / "thumb.jpg"
    if target.is_file():
        return
    vid = d.name
    for url in (
        f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg",
        f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
        yt.thumbnail_url,
    ):
        try:
            with urllib.request.urlopen(url, timeout=15) as r:
                data = r.read()
            if len(data) > 2000:  # maxresdefault absent -> petite image grise
                tmp = d / "thumb.jpg.part"
                tmp.write_bytes(data)
                os.replace(tmp, target)
                return
        except Exception:  # noqa: BLE001
            continue


def _download(vid: str) -> None:
    d = storage.video_dir(vid)
    # répartition de la progression : image 0→85 %, son 85→97 %, assemblage 97→100 %
    phase = {"offset": 0.0, "span": 0.85, "label": "image"}
    last = {"p": -1.0}

    def report(p: float, message: str, **extra) -> None:
        if abs(p - last["p"]) >= 0.005 or p in (0.0, 1.0) or extra:
            last["p"] = p
            storage.write_video_state(vid, status="downloading", progress=round(p, 4), message=message, error=None, **extra)

    def on_progress(stream: Stream, _chunk: bytes, remaining: int) -> None:
        _check_cancel(vid)
        total = stream.filesize or 1
        frac = 1 - remaining / total
        report(phase["offset"] + phase["span"] * frac, f"Téléchargement {phase['label']} — {frac * 100:.0f} %")

    report(0.0, "Connexion à YouTube…")
    yt = YouTube(storage.video_url(vid), on_progress_callback=on_progress)
    try:
        publish = yt.publish_date.date().isoformat() if yt.publish_date else None
    except Exception:  # noqa: BLE001
        publish = None
    storage.update_video_meta(
        vid,
        title=yt.title,
        author=yt.author,
        duration=yt.length,
        description=yt.description,
        publish_date=publish,
        remote_thumbnail=yt.thumbnail_url,
    )
    _save_thumbnail(yt, d)
    _check_cancel(vid)

    ffmpeg = _ffmpeg()
    videos = [s for s in yt.streams.filter(only_video=True, file_extension="mp4") if (s.video_codec or "").startswith("avc1")]
    capped = [s for s in videos if _height(s) <= MAX_HEIGHT]
    audio = yt.streams.filter(only_audio=True, file_extension="mp4").order_by("abr").desc().first()

    if ffmpeg and capped and audio:
        video = max(capped, key=lambda s: (_height(s), s.fps or 0))
        report(0.0, f"Image {video.resolution} · son {audio.abr}", resolution=video.resolution)
        vtrack = _fetch(video, d, "video.track.mp4")
        phase.update(offset=0.85, span=0.12, label="son")
        atrack = _fetch(audio, d, "audio.track.m4a")
        _check_cancel(vid)
        report(0.97, "Assemblage image + son…")
        out = d / "video.mp4.part"
        cmd = [
            ffmpeg, "-y", "-loglevel", "error",
            "-i", str(vtrack), "-i", str(atrack),
            "-map", "0:v:0", "-map", "1:a:0", "-c", "copy",
            "-movflags", "+faststart",  # index en tête : lecture / déplacement immédiats
            "-f", "mp4", str(out),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            out.unlink(missing_ok=True)
            raise RuntimeError(f"ffmpeg : {res.stderr.strip()[-300:]}")
        os.replace(out, storage.media_path(vid))
        vtrack.unlink(missing_ok=True)
        atrack.unlink(missing_ok=True)
        resolution = video.resolution
    else:
        prog = yt.streams.filter(progressive=True, file_extension="mp4").order_by("resolution").desc().first()
        if prog is None:
            raise RuntimeError("Aucun flux téléchargeable pour cette vidéo.")
        phase.update(offset=0.0, span=1.0, label="vidéo")
        report(0.0, f"Flux combiné {prog.resolution}" + ("" if ffmpeg else " (ffmpeg absent)"), resolution=prog.resolution)
        _fetch(prog, d, "video.mp4")
        resolution = prog.resolution

    size = storage.media_path(vid).stat().st_size
    storage.write_video_state(
        vid, status="done", progress=1.0, message=None, error=None, resolution=resolution, size=size
    )
    log.info("%s téléchargée (%s, %.1f Mo)", vid, resolution, size / 1e6)
