from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("REMBOBINE_DATA_DIR", BASE_DIR / "data")).resolve()
VIDEOS_DIR = DATA_DIR / "videos"
PLAYLISTS_DIR = DATA_DIR / "playlists"
for d in (VIDEOS_DIR, PLAYLISTS_DIR):
    d.mkdir(parents=True, exist_ok=True)

FRONTEND_ORIGINS = os.environ.get(
    "REMBOBINE_FRONTEND_ORIGINS", "http://localhost:3001,http://127.0.0.1:3001"
).split(",")

# Qualité maximale téléchargée (hauteur en px). 1080 par défaut ; 720 pour économiser le disque.
MAX_HEIGHT = int(os.environ.get("REMBOBINE_MAX_HEIGHT", "1080"))

# Accès protégé (optionnel) : sans REMBOBINE_PASSWORD, l'API est ouverte (usage local).
PASSWORD = os.environ.get("REMBOBINE_PASSWORD") or None
SECRET = os.environ.get("REMBOBINE_SECRET") or (f"rembobine:{PASSWORD}" if PASSWORD else "")
SESSION_DAYS = int(os.environ.get("REMBOBINE_SESSION_DAYS", "90"))
