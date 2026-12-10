"use client";

import Link from "next/link";
import { X } from "lucide-react";

import { api, type Library } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Thumb } from "./video-card";

/** File de téléchargement : la vidéo en cours (grand format) + les suivantes. */
export function QueuePanel({ library }: { library: Library }) {
  const byId = new Map(library.videos.map((v) => [v.id, v]));
  const queue = library.queue.map((id) => byId.get(id)).filter((v) => v !== undefined);
  if (!queue.length) return null;
  const [current, ...waiting] = queue;

  return (
    <section className="rise-in rounded-2xl border bg-card/50 p-5 sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-4">
        <p className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          <span className="rec-blink size-2 rounded-full bg-rec" /> Enregistrement en cours
        </p>
        <span className="font-mono text-[11px] text-muted-foreground">{queue.length} dans la file</span>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Link href={`/watch/${current.id}`} className="group flex gap-4">
          <Thumb video={current} className="w-48 shrink-0 sm:w-60" />
          <div className="min-w-0 flex-1 py-1">
            <h3 className="line-clamp-2 font-medium">{current.title ?? current.id}</h3>
            <p className="mt-1 truncate text-xs text-muted-foreground">{current.author ?? " "}</p>
            <Progress value={current.progress * 100} className="mt-4 h-1.5" />
            <p className="mt-2 truncate font-mono text-[11px] text-muted-foreground">
              {current.message ?? "En attente"}
              {current.resolution ? ` · ${current.resolution}` : ""}
            </p>
          </div>
        </Link>
        {waiting.length > 0 && (
          <ol className="flex flex-col gap-1 text-sm">
            {waiting.slice(0, 4).map((v, i) => (
              <li key={v.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                <span className="w-4 font-mono text-[11px] text-muted-foreground">{i + 2}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{v.title ?? v.id}</span>
                <Button variant="ghost" size="icon-sm" title="Retirer de la file" onClick={() => void api.cancelVideo(v.id)}>
                  <X />
                </Button>
              </li>
            ))}
            {waiting.length > 4 && <li className="px-2 pt-1 text-xs text-muted-foreground">+ {waiting.length - 4} autres</li>}
          </ol>
        )}
      </div>
    </section>
  );
}
