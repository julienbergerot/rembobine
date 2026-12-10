"""Accès à YouTube via pytubefix (fork maintenu de pytube)."""

from __future__ import annotations

from typing import Any, Iterator

from pytubefix import Playlist

from . import storage


def _walk(data: Any) -> Iterator[dict]:
    if isinstance(data, dict):
        yield data
        for v in data.values():
            yield from _walk(v)
    elif isinstance(data, list):
        for v in data:
            yield from _walk(v)


def _text(node: Any) -> str | None:
    if not isinstance(node, dict):
        return None
    if "simpleText" in node:
        return node["simpleText"]
    if "runs" in node:
        return "".join(r.get("text", "") for r in node["runs"]) or None
    if "content" in node:
        return node["content"]
    return None


def _parse_duration(text: str) -> int | None:
    try:
        parts = [int(p) for p in text.strip().split(":")]
    except ValueError:
        return None
    secs = 0
    for p in parts:
        secs = secs * 60 + p
    return secs


def _entries_info(initial_data: Any) -> dict[str, dict]:
    """Titres / durées présents dans la page de la playlist (1re page, ~100 vidéos)."""
    info: dict[str, dict] = {}
    for d in _walk(initial_data):
        lk = d.get("lockupViewModel")  # format actuel des pages playlist
        if isinstance(lk, dict) and lk.get("contentType") == "LOCKUP_CONTENT_TYPE_VIDEO" and lk.get("contentId"):
            title = _text(lk.get("metadata", {}).get("lockupMetadataViewModel", {}).get("title"))
            duration = None
            for b in _walk(lk.get("contentImage")):
                badge = b.get("thumbnailBadgeViewModel")
                if isinstance(badge, dict) and ":" in str(badge.get("text", "")):
                    duration = _parse_duration(badge["text"])
                    break
            info[lk["contentId"]] = {"title": title, "duration": duration}
            continue
        r = d.get("playlistVideoRenderer")  # ancien format
        if isinstance(r, dict) and r.get("videoId"):
            secs = r.get("lengthSeconds")
            info[r["videoId"]] = {
                "title": _text(r.get("title")),
                "duration": int(secs) if str(secs or "").isdigit() else None,
            }
    return info


def fetch_playlist(playlist_id: str) -> dict:
    """Titre, auteur et liste ordonnée des vidéos d'une playlist (toutes les pages)."""
    pl = Playlist(storage.playlist_url(playlist_id))
    ids: list[str] = []
    for url in pl.video_urls:
        try:
            kind, vid = storage.parse_url(url)
        except ValueError:
            continue
        if kind == "video" and vid not in ids:
            ids.append(vid)
    if not ids:
        raise RuntimeError("Playlist vide, privée ou introuvable.")
    try:
        info = _entries_info(pl.initial_data)
    except Exception:  # la structure de la page change souvent : les titres viendront au téléchargement
        info = {}

    def safe(attr: str):
        try:
            return getattr(pl, attr)
        except Exception:
            return None

    return {
        "title": safe("title"),
        "owner": safe("owner"),
        "description": safe("description"),
        "videos": [{"id": v, **info.get(v, {})} for v in ids],
    }
