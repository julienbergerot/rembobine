"use client";

import { useMemo, useState } from "react";
import { Film, ListVideo, Search, ServerOff } from "lucide-react";

import type { Video } from "@/lib/api";
import { useLibrary } from "@/lib/use-library";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AddForm } from "@/components/site/add-form";
import { PlaylistCard } from "@/components/site/playlist-card";
import { QueuePanel } from "@/components/site/queue-panel";
import { SiteHeader } from "@/components/site/site-header";
import { VideoCard } from "@/components/site/video-card";
import { cn, formatBytes } from "@/lib/utils";

type Filter = "all" | "offline" | "pending";

export default function Home() {
  const { library, error } = useLibrary();

  return (
    <div className="page-atmosphere relative min-h-screen">
      <SiteHeader />
      <main className="mx-auto flex max-w-7xl flex-col gap-20 px-5 pb-24">
        <section id="ajouter" className="scroll-mt-24 pt-16 sm:pt-24">
          <div className="rise-in mx-auto max-w-3xl text-center">
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border bg-card/50 px-3 py-1 font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
              <span className="size-1.5 rounded-full bg-rec" /> Vidéoclub personnel
            </p>
            <h1 className="font-display text-5xl leading-[1.02] font-semibold tracking-tight text-balance sm:text-7xl">
              Tes vidéos, <span className="text-rec">même sans réseau.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted-foreground">
              Colle un lien YouTube — une vidéo ou une playlist entière. Tout est enregistré sur l&apos;ordinateur, en bonne
              qualité, et se regarde ici, dans le train comme dans le métro.
            </p>
          </div>
          <div className="rise-in mx-auto mt-10 max-w-2xl" style={{ animationDelay: "120ms" }}>
            <AddForm />
          </div>
          {library && (
            <p className="mt-6 text-center font-mono text-[11px] text-muted-foreground">
              {library.stats.downloaded} vidéo(s) hors ligne · {formatBytes(library.stats.bytes)} utilisés ·{" "}
              {formatBytes(library.stats.disk_free)} libres
            </p>
          )}
        </section>

        {library && <QueuePanel library={library} />}

        {error && !library ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
            <ServerOff className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">La bibliothèque est momentanément indisponible.</p>
          </div>
        ) : !library ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="aspect-video rounded-lg" />
            ))}
          </div>
        ) : (
          <>
            <ContinueWatching videos={library.videos} />
            <section id="playlists" className="scroll-mt-24">
              <Heading icon={<ListVideo className="size-4" />} title="Playlists" count={library.playlists.length} />
              {library.playlists.length ? (
                <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                  {library.playlists.map((p) => (
                    <PlaylistCard key={p.id} playlist={p} />
                  ))}
                </div>
              ) : (
                <Empty>Aucune playlist pour l&apos;instant — colle le lien d&apos;une playlist ci-dessus.</Empty>
              )}
            </section>
            <AllVideos videos={library.videos} />
          </>
        )}
      </main>
      <footer className="border-t py-8 text-center text-xs text-muted-foreground">
        Rembobine · un dossier par vidéo, aucune base de données · pour un usage personnel
      </footer>
    </div>
  );
}

function Heading({ icon, title, count, children }: { icon: React.ReactNode; title: string; count?: number; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <h2 className="flex items-center gap-2.5 font-display text-3xl font-semibold tracking-tight">
        <span className="flex size-8 items-center justify-center rounded-lg border bg-card text-rec">{icon}</span>
        {title}
        {count !== undefined && <span className="font-mono text-sm font-normal text-muted-foreground">{count}</span>}
      </h2>
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">{children}</p>;
}

function ContinueWatching({ videos }: { videos: Video[] }) {
  const items = videos
    .filter((v) => v.status === "done" && v.watch && !v.watch.finished && v.watch.position > 5)
    .sort((a, b) => (b.watch?.updated_at ?? "").localeCompare(a.watch?.updated_at ?? ""))
    .slice(0, 4);
  if (!items.length) return null;
  return (
    <section>
      <Heading icon={<Film className="size-4" />} title="Reprendre" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((v) => (
          <VideoCard key={v.id} video={v} playlistId={v.playlists[0]} />
        ))}
      </div>
    </section>
  );
}

function AllVideos({ videos: all }: { videos: Video[] }) {
  // Les vidéos d'une playlist sont déjà rangées dans leur playlist : ici, seulement les vidéos seules.
  const videos = useMemo(() => all.filter((v) => v.playlists.length === 0), [all]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter(
      (v) =>
        (filter === "all" || (filter === "offline" ? v.status === "done" : v.status !== "done")) &&
        (!q || `${v.title ?? ""} ${v.author ?? ""}`.toLowerCase().includes(q)),
    );
  }, [videos, query, filter]);

  return (
    <section id="videos" className="scroll-mt-24">
      <Heading icon={<Film className="size-4" />} title="Vidéos seules" count={videos.length}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border p-0.5 text-xs">
            {(
              [
                ["all", "Toutes"],
                ["offline", "Hors ligne"],
                ["pending", "À télécharger"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={cn(
                  "rounded-md px-3 py-1.5 transition-colors",
                  filter === k ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher" className="h-8 w-48 pl-8 text-xs" />
          </div>
        </div>
      </Heading>
      {shown.length ? (
        <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((v) => (
            <VideoCard key={v.id} video={v} playlistId={v.playlists[0]} />
          ))}
        </div>
      ) : (
        <Empty>{videos.length ? "Aucune vidéo ne correspond." : "Aucune vidéo hors playlist pour l'instant — colle le lien d'une vidéo ci-dessus."}</Empty>
      )}
    </section>
  );
}
