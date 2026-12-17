# Rembobine

> Un petit « vidéoclub » personnel : télécharger des vidéos et des playlists YouTube pour les regarder hors ligne, avec reprise de la lecture.

Pour un usage personnel. **Aucune base de données** : tout tient dans des dossiers.

## En bref

- **File de téléchargement** reprenable : une vidéo à la fois, relancée automatiquement au redémarrage.
- **Qualité 1080p** : image H.264 et son AAC assemblés par ffmpeg sans réencodage.
- **Playlists suivies** : un bouton récupère les nouveaux épisodes ; une vidéo partagée entre playlists n'est stockée qu'une fois.
- **Lecteur** avec streaming par requêtes Range et mémorisation de la position.
- **Même architecture de déploiement que [PianoTrace](https://github.com/julienbergerot/pianotrace)** : proxy Next.js, mot de passe partagé, page « fermé » quand le PC est éteint.

**Stack** : Python · FastAPI · pytubefix · ffmpeg · uv — Next.js · TypeScript · Tailwind · shadcn/ui

---

- `backend/` : FastAPI + pytubefix (gestion avec **uv**)
- `frontend/` : Next.js + Tailwind + shadcn (gestion avec **pnpm**)

## Lancer

```bash
# backend : http://localhost:8001 (ffmpeg doit être dans le PATH)
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8001

# frontend : http://localhost:3001
cd frontend
pnpm install
pnpm dev
```

Colle un lien dans le champ de l'accueil :

- une vidéo (`watch?v=…`, `youtu.be/…`, `shorts/…`) ;
- une playlist (`playlist?list=…`, ou `watch?v=…&list=…`).

Re-coller un lien reprend là où ça s'était arrêté.

## Stockage

```
backend/data/
  videos/<video_id>/
    meta.json    titre, chaîne, durée, description, playlists, position de lecture
    state.json   idle | queued | downloading | done | error, progression
    video.mp4    fichier final (image + son)
    thumb.jpg    miniature locale
  playlists/<playlist_id>/
    meta.json    titre, auteur, liste ordonnée des vidéos
```

- Une vidéo présente dans plusieurs playlists n'est stockée qu'une fois.
- Supprimer `video.mp4` à la main la fait repasser en « à télécharger ».

## Téléchargement

- **Une vidéo à la fois**, dans une file (thread de fond).
- **Qualité** : image H.264 jusqu'à 1080p (`REMBOBINE_MAX_HEIGHT` pour changer) et son AAC, assemblés **sans réencodage** par ffmpeg.
  - Sans ffmpeg, repli sur le flux combiné 360p.
- **Reprise** : au redémarrage du backend, les vidéos en file ou en cours sont relancées automatiquement.
- **Nouveaux épisodes** : le bouton « Actualiser » d'une playlist relit la playlist sur YouTube et met les nouveautés dans la file.

## API

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/library` | vidéos, playlists, file, espace disque (un seul appel pour l'accueil) |
| POST | `/api/add` `{url, download}` | ajoute une vidéo ou une playlist |
| GET | `/api/videos/{id}` | détail d'une vidéo |
| GET | `/api/videos/{id}/stream` | le mp4, requêtes Range gérées (avance / recul) |
| GET | `/api/videos/{id}/thumbnail` | la miniature |
| POST | `/api/videos/{id}/download` · `/cancel` | télécharge · annule |
| DELETE | `/api/videos/{id}` | supprime le fichier |
| PUT | `/api/videos/{id}/watch` `{position, duration}` | mémorise la position de lecture |
| GET | `/api/playlists/{id}` | playlist et ses vidéos |
| POST | `/api/playlists/{id}/refresh` · `/download` · `/cancel` | nouveaux épisodes · tout télécharger · pause |
| DELETE | `/api/playlists/{id}` | supprime la playlist (garde les vidéos ajoutées seules ou présentes ailleurs) |

## Partager (Vercel + backend sur ton PC)

Même principe que PianoTrace :

- **Proxy** : le navigateur n'appelle que `/api/*` sur le domaine du site, et Next relaie vers `BACKEND_URL`.
- **Mot de passe** : partagé, mémorisé dans un cookie (`REMBOBINE_PASSWORD`).
- **PC éteint** : le site affiche « Le vidéoclub est fermé pour l'instant » avec un bouton de contact.

| Variable | Où | Rôle |
|---|---|---|
| `REMBOBINE_PASSWORD` | backend | mot de passe ; absent = ouvert (dev local) |
| `REMBOBINE_MAX_HEIGHT` | backend | qualité max (défaut 1080) |
| `REMBOBINE_DATA_DIR` | backend | dossier de stockage (défaut `backend/data`) |
| `BACKEND_URL` | frontend | URL du backend (tunnel) |
| `NEXT_PUBLIC_OWNER_NAME` / `NEXT_PUBLIC_OWNER_CONTACT` | frontend | nom et lien de contact |

Attention : via Vercel, les vidéos transitent par le proxy, ce qui consomme le quota de bande passante gratuit.
Pour regarder chez toi, utilise directement `http://localhost:3001`.
