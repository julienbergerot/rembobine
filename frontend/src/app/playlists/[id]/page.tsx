"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CloudDownload, ExternalLink, Loader2, Play, RefreshCw, Square, Trash2 } from "lucide-react";

import { api, LIBRARY_CHANGED, type PlaylistDetail } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PlaylistCover } from "@/components/site/playlist-card";
import { SiteHeader } from "@/components/site/site-header";
import { Thumb, VideoActions, watchHref } from "@/components/site/video-card";
import { VideoStatusPill } from "@/components/site/video-status";
import { formatBytes, formatDuration } from "@/lib/utils";

export default function PlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [pl, setPl] = useState<PlaylistDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPl(await api.playlist(id));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    const on = () => void load();
    window.addEventListener(LIBRARY_CHANGED, on);
    // chargement initial (setState après await)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => window.removeEventListener(LIBRARY_CHANGED, on);
  }, [load]);

  const active = (pl?.active ?? 0) > 0;
  useEffect(() => {
    const t = setInterval(load, active ? 1500 : 15000);
    return () => clearInterval(t);
  }, [active, load]);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  if (error && !pl)
    return (
      <Page>
        <div className="flex flex-col items-center gap-4 py-24 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button asChild variant="outline">
            <Link href="/">Retour</Link>
          </Button>
        </div>
      </Page>
    );
  if (!pl)
    return (
      <Page>
        <div className="flex justify-center py-24">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      </Page>
    );

  const next =
    pl.videos.find((v) => v.status === "done" && v.watch && !v.watch.finished && v.watch.position > 5) ??
    pl.videos.find((v) => v.status === "done" && !v.watch?.finished) ??
    pl.videos.find((v) => v.status === "done");
  const missing = pl.videos.filter((v) => v.status === "idle" || v.status === "error").length;
  const totalDuration = pl.videos.reduce((s, v) => s + (v.duration ?? 0), 0);

  return (
    <Page>
      <section className="grid gap-8 py-10 md:grid-cols-[minmax(0,22rem)_1fr] md:items-end">
        <PlaylistCover playlist={pl} className="rise-in shadow-2xl shadow-black/40" />
        <div className="rise-in min-w-0">
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">Playlist</p>
          <h1 className="mt-2 font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">{pl.title ?? pl.id}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {pl.owner ?? ""} · {pl.total} vidéos · {formatDuration(totalDuration)} au total
          </p>
          <div className="mt-5 max-w-md">
            <div className="mb-2 flex justify-between font-mono text-[11px] text-muted-foreground">
              <span>
                <span className="text-foreground">{pl.downloaded}</span> / {pl.total} hors ligne
                {pl.active > 0 && <span className="text-rec"> · {pl.active} en cours</span>}
                {pl.errors > 0 && <span className="text-destructive"> · {pl.errors} en erreur</span>}
              </span>
              <span>{formatBytes(pl.size)}</span>
            </div>
            <Progress value={pl.total ? (pl.downloaded / pl.total) * 100 : 0} className="h-1.5" />
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {next && (
              <Button asChild size="lg">
                <Link href={watchHref(next, pl.id)}>
                  <Play className="fill-current" /> {next.watch?.position ? "Reprendre" : "Lire"}
                </Link>
              </Button>
            )}
            {pl.active > 0 ? (
              <Button variant="secondary" size="lg" onClick={() => run("cancel", () => api.cancelPlaylist(pl.id))} disabled={!!busy}>
                {busy === "cancel" ? <Loader2 className="animate-spin" /> : <Square />} Mettre en pause
              </Button>
            ) : (
              missing > 0 && (
                <Button variant="secondary" size="lg" onClick={() => run("dl", () => api.downloadPlaylist(pl.id))} disabled={!!busy}>
                  {busy === "dl" ? <Loader2 className="animate-spin" /> : <CloudDownload />} Télécharger les {missing} manquantes
                </Button>
              )
            )}
            <Button
              variant="ghost"
              size="lg"
              title="Chercher de nouvelles vidéos dans la playlist"
              disabled={!!busy}
              onClick={() =>
                run("refresh", async () => {
                  const r = await api.refreshPlaylist(pl.id);
                  setNotice(r.added ? `${r.added} nouvelle(s) vidéo(s) ajoutée(s) à la file.` : "Rien de nouveau.");
                })
              }
            >
              {busy === "refresh" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Actualiser
            </Button>
            <Button asChild variant="ghost" size="icon-lg" title="Voir sur YouTube">
              <a href={pl.url} target="_blank" rel="noreferrer">
                <ExternalLink />
              </a>
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              title="Supprimer la playlist et ses fichiers"
              disabled={!!busy}
              onClick={() => {
                if (!confirm(`Supprimer « ${pl.title ?? pl.id} » et ses ${pl.downloaded} vidéo(s) téléchargée(s) ?`)) return;
                void run("delete", async () => {
                  await api.deletePlaylist(pl.id);
                  router.push("/");
                });
              }}
            >
              <Trash2 />
            </Button>
          </div>
          {notice && <p className="mt-3 text-sm text-muted-foreground">{notice}</p>}
        </div>
      </section>

      <ol className="flex flex-col gap-1 border-t pt-6">
        {pl.videos.map((v, i) => (
          <li key={v.id}>
            <Link href={watchHref(v, pl.id)} className="group flex items-center gap-4 rounded-xl p-2 transition-colors hover:bg-white/[0.03]">
              <span className="w-7 text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
              <Thumb video={v} className="w-32 shrink-0 rounded-md sm:w-40" />
              <div className="min-w-0 flex-1">
                <h3 className="line-clamp-2 text-sm font-medium">{v.title ?? v.id}</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <VideoStatusPill video={v} />
                  {v.watch?.finished && <span>vue</span>}
                  {v.status === "downloading" && v.message && <span className="truncate font-mono text-[11px]">{v.message}</span>}
                  {v.status === "error" && <span className="truncate text-destructive/80">{v.error}</span>}
                  {v.size ? <span className="font-mono text-[11px]">{formatBytes(v.size)}</span> : null}
                </div>
              </div>
              <VideoActions video={v} />
            </Link>
          </li>
        ))}
      </ol>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-atmosphere min-h-screen">
      <SiteHeader>
        <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
          <Link href="/#playlists">
            <ArrowLeft /> Bibliothèque
          </Link>
        </Button>
      </SiteHeader>
      <main className="mx-auto max-w-5xl px-5 pb-24">{children}</main>
    </div>
  );
}
