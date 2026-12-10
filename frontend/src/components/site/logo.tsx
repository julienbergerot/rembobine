import { cn } from "@/lib/utils";

/** Monogramme : une cassette vidéo, bobines visibles, voyant REC. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("shrink-0", className)} aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#161827" stroke="rgba(255,240,220,0.12)" />
      <rect x="5" y="9" width="22" height="14" rx="2.5" fill="#f1e7cf" />
      <rect x="8" y="12" width="16" height="7" rx="3.5" fill="#1d2033" />
      <circle cx="12" cy="15.5" r="2.2" fill="#f1e7cf" />
      <circle cx="20" cy="15.5" r="2.2" fill="#f1e7cf" />
      <circle cx="12" cy="15.5" r="0.8" fill="#1d2033" />
      <circle cx="20" cy="15.5" r="0.8" fill="#1d2033" />
      <circle cx="24.5" cy="6.5" r="2" fill="#ef5a43" />
    </svg>
  );
}
