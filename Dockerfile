# Multi-stage build: Node builds the React frontend, Python runs FastAPI.
# Deploy target: Render / Railway / Fly (any Docker-capable host).

# ---- Stage 1: build the frontend ----
FROM node:20-alpine AS frontend
WORKDIR /app/frontend
# npm skips devDependencies when NODE_ENV=production, so force them in.
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --include=dev --no-audit --no-fund
COPY frontend ./
RUN npm run build

# ---- Stage 2: Python runtime ----
FROM python:3.12-slim
WORKDIR /app

# System deps (none required; keep image small)
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# App source
COPY . .
# Bring in the built frontend from stage 1
COPY --from=frontend /app/frontend/dist ./frontend/dist

# Ensure data dir exists and seed the SQLite catalogue
RUN mkdir -p data && python -c "\
from backend.config import Settings; \
from backend.database import create_engine_for, create_session_factory, init_db; \
from backend.video_discovery import seed_videos; \
s = Settings.from_env(); e = create_engine_for(s.db_path); init_db(e); \
db = create_session_factory(e)(); seed_videos(db, s.videos_dir); db.close(); \
print('db seeded')"

EXPOSE 8000
# Render/Railway/Fly inject PORT; fall back to 8000 locally.
CMD ["sh", "-c", "python -m uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]