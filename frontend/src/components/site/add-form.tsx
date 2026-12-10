"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Link2, Loader2 } from "lucide-react";

import { api, type AddResult } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AddForm() {
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AddResult | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.add(url.trim()));
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="w-full">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card/70 p-2 shadow-2xl shadow-black/30 backdrop-blur sm:flex-row">
        <div className="relative flex-1">
          <Link2 className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Lien d'une vidéo ou d'une playlist YouTube"
            className="h-12 border-0 bg-transparent pl-10 font-mono text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
            autoComplete="off"
            spellCheck={false}
            aria-label="Lien YouTube"
          />
        </div>
        <Button type="submit" size="lg" className="h-12 rounded-xl px-6" disabled={pending || !url.trim()}>
          {pending ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          {pending ? "Lecture du lien…" : "Enregistrer"}
        </Button>
      </div>
      <div className="mt-3 min-h-5 px-1 text-sm">
        {error ? (
          <p className="text-destructive">{error}</p>
        ) : result ? (
          <p className="text-muted-foreground">
            {result.kind === "playlist" ? (
              <>
                Playlist ajoutée{result.added ? ` — ${result.added} nouvelle(s) vidéo(s) dans la file` : " — déjà connue, on reprend ce qui manque"}.{" "}
                <Link href={`/playlists/${result.id}`} className="text-foreground underline underline-offset-4">
                  Ouvrir la playlist
                </Link>
              </>
            ) : (
              <>
                Vidéo {result.added ? "ajoutée à la file" : "déjà connue"}.{" "}
                <Link href={`/watch/${result.id}`} className="text-foreground underline underline-offset-4">
                  Ouvrir
                </Link>
              </>
            )}
          </p>
        ) : (
          <p className="text-muted-foreground/70">
            Une playlist entière (<code className="font-mono text-xs">playlist?list=…</code>) ou une seule vidéo. Re-coller un
            lien reprend là où ça s&apos;était arrêté.
          </p>
        )}
      </div>
    </form>
  );
}
