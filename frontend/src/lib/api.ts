// Relatif : Next relaie /api/* vers le backend (voir next.config.ts).
export const API_URL = "";

/** Événement émis quand une requête révèle un changement d'état du backend (401, coupure…). */
export const BACKEND_CHECK = "rembobine:backend-check";
/** Événement émis après une action qui modifie la bibliothèque (ajout, suppression…). */
export const LIBRARY_CHANGED = "rembobine:library-changed";

export class AuthError extends Error {}

export type VideoStatus = "idle" | "queued" | "downloading" | "done" | "error";

export interface Watch {
  position: number;
  finished: boolean;
  updated_at: string | null;
}

export interface Video {
  id: string;
  url: string;
  title: string | null;
  author: string | null;
  duration: number | null;
  description: string | null;
  publish_date: string | null;
  playlists: string[];
  created_at: string | null;
  status: VideoStatus;
  progress: number;
  message: string | null;
  error: string | null;
  resolution: string | null;
  size: number | null;
  queue_position: number | null;
  watch: Watch | null;
}

export interface Playlist {
  id: string;
  url: string;
  title: string | null;
  owner: string | null;
  description: string | null;
  created_at: string | null;
  refreshed_at: string | null;
  video_ids: string[];
  total: number;
  downloaded: number;
  active: number;
  errors: number;
  size: number;
  cover_ids: string[];
}

export interface PlaylistDetail extends Playlist {
  videos: Video[];
}

export interface Library {
  videos: Video[];
  playlists: Playlist[];
  queue: string[];
  stats: { videos: number; downloaded: number; bytes: number; disk_free: number; disk_total: number };
}

export interface AddResult {
  kind: "video" | "playlist";
  id: string;
  added: number;
}

function notify(event = BACKEND_CHECK) {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(event));
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch (e) {
    notify(); // réseau coupé / backend injoignable
    throw e;
  }
  if (res.status === 401 && path !== "/api/login") {
    notify();
    throw new AuthError("Mot de passe requis.");
  }
  if (res.status >= 500) notify(); // proxy : backend éteint (502/504/530…)
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {}
    throw new Error(detail || `Erreur ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const enc = encodeURIComponent;

/** Exécute une action puis prévient les listes de se rafraîchir. */
async function mutate<T>(p: Promise<T>): Promise<T> {
  const r = await p;
  notify(LIBRARY_CHANGED);
  return r;
}

export const api = {
  login: (password: string) => request<{ ok: boolean }>("/api/login", { method: "POST", body: JSON.stringify({ password }) }),
  logout: () => request<{ ok: boolean }>("/api/logout", { method: "POST" }),

  library: () => request<Library>("/api/library"),
  add: (url: string, download = true) =>
    mutate(request<AddResult>("/api/add", { method: "POST", body: JSON.stringify({ url, download }) })),

  video: (id: string) => request<Video>(`/api/videos/${enc(id)}`),
  downloadVideo: (id: string) => mutate(request<Video>(`/api/videos/${enc(id)}/download`, { method: "POST" })),
  cancelVideo: (id: string) => mutate(request<Video>(`/api/videos/${enc(id)}/cancel`, { method: "POST" })),
  deleteVideo: (id: string) =>
    mutate(request<{ ok: boolean; removed: boolean }>(`/api/videos/${enc(id)}`, { method: "DELETE" })),
  saveWatch: (id: string, position: number, duration?: number) =>
    request<Watch>(`/api/videos/${enc(id)}/watch`, { method: "PUT", body: JSON.stringify({ position, duration }) }),

  playlist: (id: string) => request<PlaylistDetail>(`/api/playlists/${enc(id)}`),
  refreshPlaylist: (id: string) => mutate(request<AddResult>(`/api/playlists/${enc(id)}/refresh`, { method: "POST" })),
  downloadPlaylist: (id: string) => mutate(request<{ ok: boolean }>(`/api/playlists/${enc(id)}/download`, { method: "POST" })),
  cancelPlaylist: (id: string) => mutate(request<{ ok: boolean }>(`/api/playlists/${enc(id)}/cancel`, { method: "POST" })),
  deletePlaylist: (id: string) => mutate(request<{ ok: boolean }>(`/api/playlists/${enc(id)}`, { method: "DELETE" })),
};

export const streamUrl = (id: string) => `${API_URL}/api/videos/${enc(id)}/stream`;
export const thumbUrl = (id: string) => `${API_URL}/api/videos/${enc(id)}/thumbnail`;
