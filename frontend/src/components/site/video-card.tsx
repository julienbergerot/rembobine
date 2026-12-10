"use client";

import Link from "next/link";
import { CloudDownload, Play, Trash2, X } from "lucide-react";

import { api, thumbUrl, type Video } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn, formatDuration } from "@/lib/utils";
import { ThumbBar, VideoStatusPill } from "./video-status";

export function watchHref(video: Video, playlistId?: string) {
  return `/watch/${video.id}${playlistId ? `?list=${playlistId}` : ""}`;
}

export function Thumb({ video, className }: { video: Video; className?: string }) {
  return (
    <div className={cn("scanlines relative aspect-video overflow-hidden rounded-lg bg-muted", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbUrl(video.id)}
        alt=""
        loading="lazy"
        className={cn(
          "h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]",
          video.status !== "done" && "opacity-55 saturate-50",
        )}
      />
      {video.duration ? (
        <span className="absolute right-1.5 bottom-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">
          {formatDuration(video.duration)}
        </span>
      ) : null}
      {video.status === "done" && (
        <span className="absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
          <span className="flex size-11 items-center justify-center rounded-full bg-rec/90 text-white shadow-lg">
            <Play className="size-5 translate-x-px fill-current" />
          </span>
        </span>
      )}
      <ThumbBar video={video} />
    </div>
  );
}

/** Petits boutons d'action selon l'état : télécharger / annuler / supprimer le fichier. */
export function VideoActions({ video }: { video: Video }) {
  const stop = (fn: () => Promise<unknown>) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void fn().catch(() => {});
  };
  if (video.status === "queued" || video.status === "downloading")
    return (
      <Button variant="ghost" size="icon-sm" title="Annuler" onClick={stop(() => api.cancelVideo(video.id))}>
        <X />
      </Button>
    );
  if (video.status === "done")
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        title="Supprimer le fichier"
        onClick={stop(async () => {
          if (confirm(`Supprimer « ${video.title ?? video.id} » de l'ordinateur ?`)) await api.deleteVideo(video.id);
        })}
      >
        <Trash2 />
      </Button>
    );
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title={video.status === "error" ? "Réessayer" : "Télécharger"}
      onClick={stop(() => api.downloadVideo(video.id))}
    >
      <CloudDownload />
    </Button>
  );
}

export function VideoCard({ video, playlistId }: { video: Video; playlistId?: string }) {
  return (
    <Link href={watchHref(video, playlistId)} className="group flex flex-col gap-3">
      <Thumb video={video} />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-sm leading-snug font-medium">{video.title ?? video.id}</h3>
          <p className="mt-1 truncate text-xs text-muted-foreground">{video.author ?? " "}</p>
          <div className="mt-2">
            <VideoStatusPill video={video} />
          </div>
        </div>
        <div className="opacity-60 transition group-hover:opacity-100">
          <VideoActions video={video} />
        </div>
      </div>
    </Link>
  );
}
