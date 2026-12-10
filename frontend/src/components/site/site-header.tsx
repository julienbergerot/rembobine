"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";

import { api } from "@/lib/api";
import { refreshBackend, useBackend } from "@/lib/backend-status";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

const LABEL = { checking: "…", online: "en ligne", locked: "verrouillé", offline: "hors ligne" } as const;

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  const { status, authRequired } = useBackend();
  const logout = async () => {
    await api.logout().catch(() => {});
    await refreshBackend();
  };
  return (
    <header className="sticky top-0 z-40 border-b bg-background/70 backdrop-blur-xl supports-[backdrop-filter]:bg-background/55">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo className="size-7" />
          <span className="font-display text-xl font-semibold tracking-tight">Rembobine</span>
        </Link>
        <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
          <Link href="/#ajouter" className="transition-colors hover:text-foreground">
            Ajouter
          </Link>
          <Link href="/#playlists" className="transition-colors hover:text-foreground">
            Playlists
          </Link>
          <Link href="/#videos" className="transition-colors hover:text-foreground">
            Vidéos
          </Link>
        </nav>
        <div className="flex items-center gap-1.5">
          {children}
          <div
            className="flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] text-muted-foreground"
            title="État du serveur de téléchargement"
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                status === "online"
                  ? "bg-ok shadow-[0_0_8px] shadow-ok"
                  : status === "checking"
                    ? "bg-muted-foreground"
                    : "bg-destructive",
              )}
            />
            {LABEL[status]}
          </div>
          {authRequired && status === "online" && (
            <Button variant="ghost" size="icon-sm" onClick={logout} title="Se déconnecter">
              <LogOut />
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
