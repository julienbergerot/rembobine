"""Stockage sans base de données : des dossiers et des fichiers JSON.

    data/
      videos/<video_id>/
          meta.json    titre, chaîne, durée, description, playlists, position de lecture…
          state.json   état du téléchargement (idle | queued | downloading | done | error)
          video.mp4    fichier final (image + son), présent = téléchargement terminé
          thumb.jpg    miniature (pour une bibliothèque vraiment hors ligne)
          *.part       fichiers en cours (supprimés / repris au redémarrage)
      playlists/<playlist_id>/
          meta.json    titre, auteur, liste ordonnée des video_id

Une vidéo peut appartenir à plusieurs playlists : elle n'est stockée qu'une fois.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from .config import PLAYLISTS_DIR, VIDEOS_DIR

_VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_PLAYLIST_ID = re.compile(r"^[A-Za-z0-9_-]{10,64}$")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# --- URLs -------------------------------------------------------------------


def parse_url(url: str) -> tuple[str, str]:
    """('video' | 'playlist', identifiant) pour toute forme d'URL YouTube.

    - …/playlist?list=PL…            -> playlist
    - …/watch?v=…&list=PL…           -> playlist (on veut en général toute la série)
    - …/watch?v=…&list=RD…           -> vidéo (les « mix » RD… sont générés à la volée)
    - youtu.be/…, /shorts/…, /embed/…, /live/… -> vidéo
    """
    url = url.strip()
    if _VIDEO_ID.match(url):
        return "video", url
    parsed = urlparse(url if "://" in url else f"https://{url}")
    host = (parsed.hostname or "").lower().removeprefix("www.").removeprefix("m.").removeprefix("music.")
    if not (host == "youtu.be" or host.endswith("youtube.com") or host.endswith("youtube-nocookie.com")):
        raise ValueError("Ce n'est pas un lien YouTube.")
    query = parse_qs(parsed.query)
    lst = query.get("list", [None])[0]
    if lst and _PLAYLIST_ID.match(lst) and not lst.startswith("RD"):
        return "playlist", lst

    candidate: str | None = None
    if host == "youtu.be":
        candidate = parsed.path.lstrip("/").split("/")[0]
    elif parsed.path == "/watch":
        candidate = query.get("v", [None])[0]
    else:
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) >= 2 and parts[0] in {"shorts", "embed", "live", "v"}:
            candidate = parts[1]
    if not candidate or not _VIDEO_ID.match(candidate):
        raise ValueError("Lien YouTube non reconnu (ni vidéo, ni playlist).")
    return "video", candidate


def video_url(video_id: str) -> str:
    return f"https://www.youtube.com/watch?v={video_id}"


def playlist_url(playlist_id: str) -> str:
    return f"https://www.youtube.com/playlist?list={playlist_id}"


# --- JSON ---------------------------------------------------------------------


def read_json(path: Path, default: Any = None) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def _replace(src: str, dst: Path) -> None:
    """os.replace, en réessayant : sous Windows, le remplacement échoue (WinError 5)
    si le fichier est lu au même moment (API, antivirus, indexation)."""
    for attempt in range(20):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if attempt == 19:
                raise
            time.sleep(0.05 * (attempt + 1))


def write_json(path: Path, data: Any) -> None:
    """Écriture atomique (fichier temporaire + rename) : jamais de JSON à moitié écrit."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        _replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


# --- vidéos -------------------------------------------------------------------


def video_dir(video_id: str) -> Path:
    if not _VIDEO_ID.match(video_id):
        raise ValueError(f"Identifiant de vidéo invalide : {video_id!r}")
    return VIDEOS_DIR / video_id


def video_exists(video_id: str) -> bool:
    try:
        return (video_dir(video_id) / "meta.json").is_file()
    except ValueError:
        return False


def list_video_ids() -> list[str]:
    return [p.name for p in VIDEOS_DIR.iterdir() if p.is_dir() and (p / "meta.json").is_file()]


def read_video_meta(video_id: str) -> dict:
    return read_json(video_dir(video_id) / "meta.json", {})


def write_video_meta(video_id: str, meta: dict) -> None:
    write_json(video_dir(video_id) / "meta.json", meta)


def update_video_meta(video_id: str, **fields: Any) -> dict:
    meta = read_video_meta(video_id)
    meta.update({k: v for k, v in fields.items() if v is not None})
    write_video_meta(video_id, meta)
    return meta


def read_video_state(video_id: str) -> dict:
    return read_json(video_dir(video_id) / "state.json", None) or {"status": "idle", "progress": 0.0}


def write_video_state(video_id: str, **fields: Any) -> dict:
    state = read_video_state(video_id)
    state.update(fields)
    state["updated_at"] = now_iso()
    write_json(video_dir(video_id) / "state.json", state)
    return state


def media_path(video_id: str) -> Path:
    return video_dir(video_id) / "video.mp4"


def ensure_video(video_id: str, *, title: str | None = None, duration: int | None = None, playlist: str | None = None) -> dict:
    """Crée le dossier d'une vidéo si besoin (sans la télécharger) et la rattache à une playlist."""
    d = video_dir(video_id)
    d.mkdir(parents=True, exist_ok=True)
    meta = read_video_meta(video_id)
    if not meta:
        meta = {
            "id": video_id,
            "url": video_url(video_id),
            "title": title,
            "author": None,
            "duration": duration,
            "description": None,
            "publish_date": None,
            "remote_thumbnail": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
            "playlists": [],
            "created_at": now_iso(),
            "watch": None,
        }
    else:
        meta["title"] = meta.get("title") or title
        meta["duration"] = meta.get("duration") or duration
    if playlist and playlist not in meta["playlists"]:
        meta["playlists"].append(playlist)
    write_video_meta(video_id, meta)
    return meta


# --- playlists ------------------------------------------------------------------


def playlist_dir(playlist_id: str) -> Path:
    if not _PLAYLIST_ID.match(playlist_id):
        raise ValueError(f"Identifiant de playlist invalide : {playlist_id!r}")
    return PLAYLISTS_DIR / playlist_id


def playlist_exists(playlist_id: str) -> bool:
    try:
        return (playlist_dir(playlist_id) / "meta.json").is_file()
    except ValueError:
        return False


def list_playlist_ids() -> list[str]:
    return [p.name for p in PLAYLISTS_DIR.iterdir() if p.is_dir() and (p / "meta.json").is_file()]


def read_playlist(playlist_id: str) -> dict:
    return read_json(playlist_dir(playlist_id) / "meta.json", {})


def write_playlist(playlist_id: str, meta: dict) -> None:
    write_json(playlist_dir(playlist_id) / "meta.json", meta)
