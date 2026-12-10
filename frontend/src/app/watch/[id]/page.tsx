"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, CloudDownload, ExternalLink, Loader2, SkipForward, Trash2, X } from "lucide-react";

import { api, LIBRARY_CHANGED, streamUrl, thumbUrl, type PlaylistDetail, type Video } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { SiteHeader } from "@/components/site/site-header";
import { Thumb, watchHref } from "@/components/site/video-card";
import { VideoStatusPill } from "@/components/site/video-status";
import { cn, formatBytes, formatDuration } from "@/lib/utils";

const AUTOPLAY_DELAY = 6; // s avant l'épisode suivant

export default function WatchPage() {
  return (
    <Suspense>
      <Watch />
    </Suspense>
  );
}

function Watch() {
  const { id } = useParams<{ id: string }>();
  const listId = useSearchParams().get("list");
  const router = useRouter();
  const [video, setVideo] = useState<Video | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [v, p] = await Promise.all([api.video(id), listId ? api.playlist(listId).catch(() => null) : null]);
      setVideo(v);
      setPlaylist(p);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id, listId]);

  useEffect(() => {
    const on = () => void load();
    window.addEventListener(LIBRARY_CHANGED, on);
    // chargement initial (setState après await)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => window.removeEventListener(LIBRARY_CHANGED, on);
  }, [load]);

  // suivi du téléchargement si la vidéo n'est pas encore là
  // (et de la playlist affichée à côté, si elle se télécharge)
  const pending = video?.status === "queued" || video?.status === "downloading" || (playlist?.active ?? 0) > 0;
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [pending, load]);

  const idx = playlist ? playlist.videos.findIndex((v) => v.id === id) : -1;
  const next = idx >= 0 ? playlist!.videos.slice(idx + 1).find((v) => v.status === "done") : undefined;

  return (
    <div className="page-atmosphere min-h-screen">
      <SiteHeader>
        <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
          <Link href={listId ? `/playlists/${listId}` : "/#videos"}>
            <ArrowLeft /> {listId ? "Playlist" : "Bibliothèque"}
          </Link>
        </Button>
      </SiteHeader>
      <main className="mx-auto grid max-w-7xl gap-8 px-5 py-6 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {error && !video ? (
            <div className="flex aspect-video flex-col items-center justify-center gap-4 rounded-2xl border">
              <p className="text-sm text-destructive">{error}</p>
              <Button asChild variant="outline">
                <Link href="/">Retour</Link>
              </Button>
            </div>
          ) : !video ? (
            <div className="flex aspect-video items-center justify-center rounded-2xl border bg-black/40">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : video.status === "done" ? (
            <Player
              key={video.id}
              video={video}
              next={next}
              onNext={() => next && router.push(watchHref(next, listId ?? undefined))}
            />
          ) : (
            <NotYet video={video} />
          )}
          {video && <Details video={video} />}
        </div>
        {playlist && <Sidebar playlist={playlist} currentId={id} />}
      </main>
    </div>
  );
}

/** Lecteur HTML5 : reprise de position, sauvegarde régulière, enchaînement automatique. */
function Player({ video, next, onNext }: { video: Video; next?: Video; onNext: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(0);
  const [countdown, setCountdown] = useState<number | null>(null);

  const save = useCallback(
    (force = false) => {
      const el = ref.current;
      if (!el || !Number.isFinite(el.duration)) return;
      const now = Date.now();
      if (!force && now - lastSaved.current < 5000) return;
      lastSaved.current = now;
      void api.saveWatch(video.id, el.currentTime, el.duration).catch(() => {});
    },
    [video.id],
  );

  // sauvegarde quand on quitte la page / l'onglet
  useEffect(() => {
    const onHide = () => save(true);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      onHide();
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [save]);

  // compte à rebours avant l'épisode suivant
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      onNext();
      return;
    }
    const t = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown, onNext]);

  return (
    <div className="relative overflow-hidden rounded-2xl border bg-black shadow-2xl shadow-black/50">
      <video
        ref={ref}
        src={streamUrl(video.id)}
        poster={thumbUrl(video.id)}
        controls
        autoPlay
        playsInline
        className="aspect-video w-full bg-black"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          const pos = video.watch?.position ?? 0;
          if (!video.watch?.finished && pos > 5 && pos < el.duration - 10) el.currentTime = pos;
        }}
        onTimeUpdate={() => save()}
        onPause={() => save(true)}
        onSeeked={() => save(true)}
        onPlay={() => setCountdown(null)}
        onEnded={() => {
          save(true);
          if (next) setCountdown(AUTOPLAY_DELAY);
        }}
      />
      {countdown !== null && next && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="flex max-w-sm flex-col items-center gap-4 text-center">
            <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">À suivre dans {countdown} s</p>
            <Thumb video={next} className="w-64" />
            <p className="line-clamp-2 font-medium">{next.title}</p>
            <div className="flex gap-2">
              <Button onClick={onNext}>
                <SkipForward /> Lire maintenant
              </Button>
              <Button variant="ghost" onClick={() => setCountdown(null)}>
                <X /> Annuler
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Vidéo pas encore téléchargée : miniature + état + bouton. */
function NotYet({ video }: { video: Video }) {
  const active = video.status === "queued" || video.status === "downloading";
  return (
    <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl border bg-black">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumbUrl(video.id)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30 blur-sm" />
      <div className="relative flex w-full max-w-sm flex-col items-center gap-4 px-6 text-center">
        {active ? (
          <>
            <p className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
              <span className="rec-blink size-2 rounded-full bg-rec" />
              {video.status === "queued" ? `En file${video.queue_position ? ` (n° ${video.queue_position})` : ""}` : "Enregistrement"}
            </p>
            <Progress value={video.progress * 100} className="h-1.5" />
            <p className="font-mono text-xs text-muted-foreground">{video.message ?? " "}</p>
            <Button variant="ghost" size="sm" onClick={() => void api.cancelVideo(video.id)}>
              <X /> Annuler
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {video.status === "error" ? (
                <span className="text-destructive">Échec : {video.error}</span>
              ) : (
                "Cette vidéo n'est pas encore sur l'ordinateur."
              )}
            </p>
            <Button onClick={() => void api.downloadVideo(video.id)}>
              <CloudDownload /> {video.status === "error" ? "Réessayer" : "Télécharger maintenant"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function Details({ video }: { video: Video }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-5">
      <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">{video.title ?? video.id}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <span className="text-foreground">{video.author}</span>
        {video.publish_date && <span>{new Date(video.publish_date).toLocaleDateString("fr-FR", { dateStyle: "long" })}</span>}
        <VideoStatusPill video={video} />
        {video.resolution && video.status === "done" && <span className="font-mono text-xs">{video.resolution}</span>}
        {video.size ? <span className="font-mono text-xs">{formatBytes(video.size)}</span> : null}
        <span className="ml-auto flex gap-1">
          <Button asChild variant="ghost" size="icon-sm" title="Voir sur YouTube">
            <a href={video.url} target="_blank" rel="noreferrer">
              <ExternalLink />
            </a>
          </Button>
          {video.status === "done" && (
            <Button
              variant="ghost"
              size="icon-sm"
              title="Supprimer le fichier"
              onClick={async () => {
                if (!confirm("Supprimer cette vidéo de l'ordinateur ?")) return;
                const r = await api.deleteVideo(video.id);
                if (r.removed) router.push("/");
              }}
            >
              <Trash2 />
            </Button>
          )}
        </span>
      </div>
      {video.description && (
        <div className="mt-4 rounded-xl border bg-card/40 p-4 text-sm">
          <p className={cn("leading-relaxed whitespace-pre-line text-muted-foreground", !open && "line-clamp-3")}>{video.description}</p>
          <button onClick={() => setOpen((o) => !o)} className="mt-2 text-xs text-foreground hover:underline">
            {open ? "Réduire" : "Afficher plus"}
          </button>
        </div>
      )}
    </div>
  );
}

function Sidebar({ playlist, currentId }: { playlist: PlaylistDetail; currentId: string }) {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector("[data-current]")?.scrollIntoView({ block: "center" });
  }, [currentId]);
  return (
    <aside className="flex max-h-[calc(100dvh-7rem)] flex-col overflow-hidden rounded-2xl border bg-card/40 lg:sticky lg:top-20">
      <Link href={`/playlists/${playlist.id}`} className="border-b p-4 hover:bg-white/[0.02]">
        <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">Playlist</p>
        <h2 className="mt-1 line-clamp-1 font-display text-lg font-semibold">{playlist.title}</h2>
        <p className="font-mono text-[11px] text-muted-foreground">
          {playlist.downloaded} / {playlist.total} hors ligne
        </p>
      </Link>
      <ol ref={listRef} className="flex-1 overflow-y-auto p-2">
        {playlist.videos.map((v, i) => (
          <li key={v.id} data-current={v.id === currentId ? "" : undefined}>
            <Link
              href={watchHref(v, playlist.id)}
              className={cn(
                "group flex gap-3 rounded-lg p-2 transition-colors hover:bg-white/[0.04]",
                v.id === currentId && "bg-white/[0.06]",
              )}
            >
              <span className="w-5 pt-1 text-right font-mono text-[10px] text-muted-foreground">
                {v.id === currentId ? <span className="text-rec">▶</span> : i + 1}
              </span>
              <Thumb video={v} className="w-28 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-xs leading-snug font-medium">{v.title ?? v.id}</p>
                <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                  {v.status === "done" ? (v.watch?.finished ? "vue" : formatDuration(v.duration)) : <VideoStatusPill video={v} />}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </aside>
  );
}
