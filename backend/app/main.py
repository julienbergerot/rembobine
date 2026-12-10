"""API Rembobine : télécharger des vidéos / playlists YouTube et les regarder hors ligne.

Pas de base de données : tout est dans data/ (voir storage.py).
"""

from __future__ import annotations

import asyncio
import logging
import shutil
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel

from . import auth, downloader, storage, youtube
from .config import DATA_DIR, FRONTEND_ORIGINS

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

VideoStatus = Literal["idle", "queued", "downloading", "done", "error"]


@asynccontextmanager
async def lifespan(_: FastAPI):
    downloader.recover()
    yield


app = FastAPI(title="Rembobine API", version="0.1.0", lifespan=lifespan)
app.middleware("http")(auth.middleware)  # avant CORS -> CORS reste la couche externe
app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)


# --- schémas -----------------------------------------------------------------------


class Watch(BaseModel):
    position: float = 0.0
    finished: bool = False
    updated_at: str | None = None


class Video(BaseModel):
    id: str
    url: str
    title: str | None
    author: str | None
    duration: int | None
    description: str | None = None
    publish_date: str | None = None
    playlists: list[str]
    created_at: str | None
    status: VideoStatus
    progress: float
    message: str | None = None
    error: str | None = None
    resolution: str | None = None
    size: int | None = None
    queue_position: int | None = None
    watch: Watch | None = None


class Playlist(BaseModel):
    id: str
    url: str
    title: str | None
    owner: str | None
    description: str | None = None
    created_at: str | None
    refreshed_at: str | None
    video_ids: list[str]
    total: int
    downloaded: int
    active: int
    errors: int
    size: int
    cover_ids: list[str]


class PlaylistDetail(Playlist):
    videos: list[Video]


class Stats(BaseModel):
    videos: int
    downloaded: int
    bytes: int
    disk_free: int
    disk_total: int


class Library(BaseModel):
    videos: list[Video]
    playlists: list[Playlist]
    queue: list[str]
    stats: Stats


class AddRequest(BaseModel):
    url: str
    download: bool = True


class AddResult(BaseModel):
    kind: Literal["video", "playlist"]
    id: str
    added: int = 0


class WatchUpdate(BaseModel):
    position: float
    duration: float | None = None


class Login(BaseModel):
    password: str


# --- construction des réponses ------------------------------------------------------


def build_video(video_id: str, queue: dict | None = None) -> Video:
    meta = storage.read_video_meta(video_id)
    st = storage.read_video_state(video_id)
    queue = queue or downloader.snapshot()
    has_file = storage.media_path(video_id).is_file()
    status = st.get("status", "idle")
    if has_file:
        status = "done"
    elif status == "done":
        status = "idle"  # fichier supprimé à la main
    elif status in {"queued", "downloading"} and video_id != queue["current"] and video_id not in queue["waiting"]:
        status = "queued"  # sera repris (file reconstruite au démarrage)
    pos = queue["waiting"].index(video_id) + 1 if video_id in queue["waiting"] else None
    return Video(
        id=video_id,
        url=meta.get("url", storage.video_url(video_id)),
        title=meta.get("title"),
        author=meta.get("author"),
        duration=meta.get("duration"),
        description=meta.get("description"),
        publish_date=meta.get("publish_date"),
        playlists=meta.get("playlists", []),
        created_at=meta.get("created_at"),
        status=status,
        progress=1.0 if status == "done" else float(st.get("progress", 0.0)),
        message=st.get("message") if status in {"queued", "downloading"} else None,
        error=st.get("error") if status == "error" else None,
        resolution=st.get("resolution"),
        size=storage.media_path(video_id).stat().st_size if has_file else None,
        queue_position=pos,
        watch=meta.get("watch"),
    )


def build_playlist(playlist_id: str, videos: dict[str, Video]) -> Playlist:
    meta = storage.read_playlist(playlist_id)
    ids = meta.get("video_ids", [])
    vs = [videos[i] for i in ids if i in videos]
    return Playlist(
        id=playlist_id,
        url=storage.playlist_url(playlist_id),
        title=meta.get("title"),
        owner=meta.get("owner"),
        description=meta.get("description"),
        created_at=meta.get("created_at"),
        refreshed_at=meta.get("refreshed_at"),
        video_ids=ids,
        total=len(ids),
        downloaded=sum(v.status == "done" for v in vs),
        active=sum(v.status in {"queued", "downloading"} for v in vs),
        errors=sum(v.status == "error" for v in vs),
        size=sum(v.size or 0 for v in vs),
        cover_ids=ids[:4],
    )


def all_videos() -> dict[str, Video]:
    q = downloader.snapshot()
    return {vid: build_video(vid, q) for vid in storage.list_video_ids()}


def require_video(video_id: str) -> None:
    if not storage.video_exists(video_id):
        raise HTTPException(404, "Vidéo inconnue.")


def require_playlist(playlist_id: str) -> None:
    if not storage.playlist_exists(playlist_id):
        raise HTTPException(404, "Playlist inconnue.")


def sync_playlist(playlist_id: str, download: bool) -> int:
    """(Re)lit la playlist sur YouTube, crée les vidéos manquantes. Renvoie le nombre de nouvelles vidéos."""
    try:
        data = youtube.fetch_playlist(playlist_id)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(502, f"Impossible de lire la playlist : {exc}") from exc
    meta = storage.read_playlist(playlist_id) or {"id": playlist_id, "created_at": storage.now_iso()}
    before = set(meta.get("video_ids", []))
    ids = [v["id"] for v in data["videos"]]
    # une vidéo retirée de la playlist sur YouTube reste chez nous (en fin de liste)
    ids += [v for v in meta.get("video_ids", []) if v not in ids]
    meta.update(
        title=data["title"] or meta.get("title"),
        owner=data["owner"] or meta.get("owner"),
        description=data["description"] or meta.get("description"),
        video_ids=ids,
        refreshed_at=storage.now_iso(),
    )
    storage.write_playlist(playlist_id, meta)
    for v in data["videos"]:
        storage.ensure_video(v["id"], title=v.get("title"), duration=v.get("duration"), playlist=playlist_id)
        if download:
            downloader.enqueue(v["id"])
    return len(set(ids) - before)


def delete_video_files(video_id: str) -> None:
    downloader.cancel(video_id)
    d = storage.video_dir(video_id)
    for name in ("video.mp4", "video.track.mp4", "audio.track.m4a"):
        (d / name).unlink(missing_ok=True)
    for p in d.glob("*.part"):
        p.unlink(missing_ok=True)
    storage.write_video_state(video_id, status="idle", progress=0.0, error=None, message=None)


# --- routes ------------------------------------------------------------------------------


@app.get("/api/health")
def health(request: Request) -> dict:
    return {"ok": True, "auth_required": auth.enabled(), "authenticated": auth.authenticated(request)}


@app.post("/api/login")
async def login(body: Login, request: Request, response: Response) -> dict:
    if not auth.enabled():
        return {"ok": True}
    if not auth.check_password(body.password):
        await asyncio.sleep(1.0)
        raise HTTPException(401, "Mot de passe incorrect.")
    auth.set_cookie(request, response)
    return {"ok": True}


@app.post("/api/logout")
def logout(response: Response) -> dict:
    auth.clear_cookie(response)
    return {"ok": True}


@app.get("/api/library", response_model=Library)
def library() -> Library:
    """Tout ce qu'affiche l'accueil, en un appel."""
    videos = all_videos()
    playlists = [build_playlist(p, videos) for p in storage.list_playlist_ids()]
    q = downloader.snapshot()
    du = shutil.disk_usage(DATA_DIR)
    return Library(
        videos=sorted(videos.values(), key=lambda v: v.created_at or "", reverse=True),
        playlists=sorted(playlists, key=lambda p: p.created_at or "", reverse=True),
        queue=([q["current"]] if q["current"] else []) + q["waiting"],
        stats=Stats(
            videos=len(videos),
            downloaded=sum(v.status == "done" for v in videos.values()),
            bytes=sum(v.size or 0 for v in videos.values()),
            disk_free=du.free,
            disk_total=du.total,
        ),
    )


@app.post("/api/add", response_model=AddResult)
def add(body: AddRequest) -> AddResult:
    """Colle un lien : vidéo seule ou playlist entière. Idempotent (re-coller = reprendre)."""
    try:
        kind, ident = storage.parse_url(body.url)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if kind == "playlist":
        added = sync_playlist(ident, body.download)
        return AddResult(kind="playlist", id=ident, added=added)
    created = not storage.video_exists(ident)
    storage.ensure_video(ident)
    storage.update_video_meta(ident, standalone=True)  # ajoutée pour elle-même : survit à ses playlists
    if body.download:
        downloader.enqueue(ident)
    return AddResult(kind="video", id=ident, added=int(created))


# vidéos


@app.get("/api/videos/{video_id}", response_model=Video)
def get_video(video_id: str) -> Video:
    require_video(video_id)
    return build_video(video_id)


@app.post("/api/videos/{video_id}/download", response_model=Video)
def download_video(video_id: str) -> Video:
    require_video(video_id)
    downloader.enqueue(video_id, front=True)
    return build_video(video_id)


@app.post("/api/videos/{video_id}/cancel", response_model=Video)
def cancel_video(video_id: str) -> Video:
    require_video(video_id)
    downloader.cancel(video_id)
    st = storage.read_video_state(video_id)
    if st.get("status") == "queued":
        storage.write_video_state(video_id, status="idle", progress=0.0, message=None)
    return build_video(video_id)


@app.delete("/api/videos/{video_id}")
def delete_video(video_id: str) -> dict:
    """Supprime le fichier. Une vidéo hors playlist disparaît complètement ; sinon elle reste listée."""
    require_video(video_id)
    delete_video_files(video_id)
    meta = storage.read_video_meta(video_id)
    if not meta.get("playlists"):
        shutil.rmtree(storage.video_dir(video_id), ignore_errors=True)
        return {"ok": True, "removed": True}
    return {"ok": True, "removed": False}


@app.put("/api/videos/{video_id}/watch", response_model=Watch)
def save_watch(video_id: str, body: WatchUpdate) -> Watch:
    """Mémorise où on en est (reprise de lecture)."""
    require_video(video_id)
    dur = body.duration or storage.read_video_meta(video_id).get("duration") or 0
    finished = bool(dur) and body.position >= dur * 0.95
    w = Watch(position=0.0 if finished else round(body.position, 1), finished=finished, updated_at=storage.now_iso())
    storage.update_video_meta(video_id, watch=w.model_dump())
    return w


@app.get("/api/videos/{video_id}/stream")
def stream(video_id: str) -> FileResponse:
    """Le fichier mp4 (requêtes Range gérées : on peut avancer / reculer dans la vidéo)."""
    require_video(video_id)
    path = storage.media_path(video_id)
    if not path.is_file():
        raise HTTPException(404, "Vidéo pas encore téléchargée.")
    return FileResponse(path, media_type="video/mp4")


@app.get("/api/videos/{video_id}/thumbnail", response_model=None)
def thumbnail(video_id: str) -> Response:
    require_video(video_id)
    path = storage.video_dir(video_id) / "thumb.jpg"
    if path.is_file():
        return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})
    return RedirectResponse(f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg")


# playlists


@app.get("/api/playlists/{playlist_id}", response_model=PlaylistDetail)
def get_playlist(playlist_id: str) -> PlaylistDetail:
    require_playlist(playlist_id)
    q = downloader.snapshot()
    ids = storage.read_playlist(playlist_id).get("video_ids", [])
    videos = {i: build_video(i, q) for i in ids if storage.video_exists(i)}
    p = build_playlist(playlist_id, videos)
    return PlaylistDetail(**p.model_dump(), videos=[videos[i] for i in ids if i in videos])


@app.post("/api/playlists/{playlist_id}/refresh", response_model=AddResult)
def refresh_playlist(playlist_id: str, download: bool = True) -> AddResult:
    """Relit la playlist sur YouTube (nouveaux épisodes) et télécharge ce qui manque."""
    require_playlist(playlist_id)
    added = sync_playlist(playlist_id, download)
    return AddResult(kind="playlist", id=playlist_id, added=added)


@app.post("/api/playlists/{playlist_id}/download")
def download_playlist(playlist_id: str) -> dict:
    require_playlist(playlist_id)
    ids = storage.read_playlist(playlist_id).get("video_ids", [])
    for vid in ids:
        if storage.video_exists(vid):
            downloader.enqueue(vid)
    return {"ok": True}


@app.post("/api/playlists/{playlist_id}/cancel")
def cancel_playlist(playlist_id: str) -> dict:
    require_playlist(playlist_id)
    for vid in storage.read_playlist(playlist_id).get("video_ids", []):
        if storage.video_exists(vid) and downloader.is_active(vid):
            downloader.cancel(vid)
            if storage.read_video_state(vid).get("status") == "queued":
                storage.write_video_state(vid, status="idle", progress=0.0, message=None)
    return {"ok": True}


@app.delete("/api/playlists/{playlist_id}")
def delete_playlist(playlist_id: str) -> dict:
    """Supprime la playlist et ses vidéos, sauf celles d'une autre playlist ou ajoutées seules."""
    require_playlist(playlist_id)
    for vid in storage.read_playlist(playlist_id).get("video_ids", []):
        if not storage.video_exists(vid):
            continue
        meta = storage.read_video_meta(vid)
        others = [p for p in meta.get("playlists", []) if p != playlist_id]
        if others or meta.get("standalone"):
            meta["playlists"] = others
            storage.write_video_meta(vid, meta)
        else:
            delete_video_files(vid)
            shutil.rmtree(storage.video_dir(vid), ignore_errors=True)
    shutil.rmtree(storage.playlist_dir(playlist_id), ignore_errors=True)
    return {"ok": True}
