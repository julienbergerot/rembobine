"use client";

import { useCallback, useEffect, useState } from "react";

import { api, LIBRARY_CHANGED, type Library } from "./api";

/**
 * Bibliothèque complète (vidéos, playlists, file, stats), rafraîchie :
 *  - toutes les 1,5 s tant que quelque chose se télécharge ;
 *  - toutes les 15 s sinon ;
 *  - immédiatement après une action (événement LIBRARY_CHANGED).
 */
export function useLibrary() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      setLibrary(await api.library());
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    const onChange = () => void load();
    window.addEventListener(LIBRARY_CHANGED, onChange);
    // chargement initial (setState après await)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => window.removeEventListener(LIBRARY_CHANGED, onChange);
  }, [load]);

  const busy = (library?.queue.length ?? 0) > 0;
  useEffect(() => {
    const id = setInterval(load, busy ? 1500 : 15000);
    return () => clearInterval(id);
  }, [busy, load]);

  return { library, error, reload: load };
}
