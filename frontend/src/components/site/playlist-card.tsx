import Link from "next/link";
import { ListVideo } from "lucide-react";

import { thumbUrl, type Playlist } from "@/lib/api";
import { Progress } from "@/components/ui/progress";
import { cn, formatBytes } from "@/lib/utils";

/** Mosaïque des 4 premières miniatures, façon jaquette. */
export function PlaylistCover({ playlist, className }: { playlist: Playlist; className?: string }) {
  const ids = playlist.cover_ids;
  return (
    <div className={cn("scanlines relative grid aspect-video grid-cols-2 grid-rows-2 overflow-hidden rounded-xl bg-muted", className)}>
      {ids.slice(0, 4).map((id, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={id}
          src={thumbUrl(id)}
          alt=""
          loading="lazy"
          className={cn("h-full w-full object-cover", ids.length === 1 && "col-span-2 row-span-2", ids.length === 3 && i === 0 && "row-span-2")}
        />
      ))}
      <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">
        <ListVideo className="size-3" /> {playlist.total}
      </span>
    </div>
  );
}

export function PlaylistCard({ playlist }: { playlist: Playlist }) {
  const pct = playlist.total ? (playlist.downloaded / playlist.total) * 100 : 0;
  return (
    <Link href={`/playlists/${playlist.id}`} className="group flex flex-col gap-3">
      <div className="relative">
        {/* tranche de cassettes empilées derrière la jaquette */}
        <div className="absolute inset-x-3 -top-1.5 h-3 rounded-t-xl bg-white/[0.06]" />
        <div className="absolute inset-x-6 -top-3 h-3 rounded-t-xl bg-white/[0.03]" />
        <PlaylistCover playlist={playlist} className="transition duration-500 group-hover:-translate-y-0.5" />
      </div>
      <div>
        <h3 className="line-clamp-1 font-display text-lg font-semibold">{playlist.title ?? playlist.id}</h3>
        <p className="truncate text-xs text-muted-foreground">{playlist.owner ?? " "}</p>
        <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-muted-foreground">
          <span>
            <span className="text-foreground">{playlist.downloaded}</span> / {playlist.total} hors ligne
            {playlist.active > 0 && <span className="text-rec"> · {playlist.active} en cours</span>}
          </span>
          <span>{formatBytes(playlist.size)}</span>
        </div>
        <Progress value={pct} className="mt-2 h-1" />
      </div>
    </Link>
  );
}
