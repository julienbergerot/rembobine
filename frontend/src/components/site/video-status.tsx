"use client";

import { AlertTriangle, Check, Clock, CloudDownload, Loader2 } from "lucide-react";

import type { Video } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Pastille d'état d'une vidéo (hors ligne / en file / en cours / erreur / pas téléchargée). */
export function VideoStatusPill({ video, className }: { video: Video; className?: string }) {
  const base = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap";
  switch (video.status) {
    case "done":
      return (
        <span className={cn(base, "border-ok/25 bg-ok/10 text-ok", className)}>
          <Check className="size-3" /> hors ligne
        </span>
      );
    case "downloading":
      return (
        <span className={cn(base, "border-rec/30 bg-rec/10 text-rec", className)}>
          <Loader2 className="size-3 animate-spin" /> {Math.round(video.progress * 100)} %
        </span>
      );
    case "queued":
      return (
        <span className={cn(base, "border-tape/25 bg-tape/10 text-tape", className)}>
          <Clock className="size-3" /> en file{video.queue_position ? ` · ${video.queue_position}` : ""}
        </span>
      );
    case "error":
      return (
        <span className={cn(base, "border-destructive/30 bg-destructive/10 text-destructive", className)} title={video.error ?? ""}>
          <AlertTriangle className="size-3" /> erreur
        </span>
      );
    default:
      return (
        <span className={cn(base, "border-white/10 text-muted-foreground", className)}>
          <CloudDownload className="size-3" /> en ligne seulement
        </span>
      );
  }
}

/** Fine barre en bas d'une miniature : progression du téléchargement, ou de la lecture. */
export function ThumbBar({ video }: { video: Video }) {
  if (video.status === "downloading" || video.status === "queued") {
    return (
      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
        <div className="progress-shimmer h-full bg-rec transition-[width] duration-500" style={{ width: `${video.progress * 100}%` }} />
      </div>
    );
  }
  const w = video.watch;
  if (video.status === "done" && w && (w.finished || w.position > 5) && video.duration) {
    const pct = w.finished ? 100 : Math.min(100, (w.position / video.duration) * 100);
    return (
      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
        <div className={cn("h-full", w.finished ? "bg-white/40" : "bg-tape")} style={{ width: `${pct}%` }} />
      </div>
    );
  }
  return null;
}
