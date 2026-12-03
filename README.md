# Behavioral AI

**You scroll. We observe. AI predicts.**

A local-first multi-participant behavioural preference study. An organizer projects one QR code; every participant opens an independent 15-clip reel on their own phone, and the organizer watches live progress and frozen results on a shared dashboard and projector.

No accounts. No cloud APIs. No paid services. No camera, microphone, or identity data. Everything runs on the machine hosting the app with SQLite and scikit-learn.

---

## What is new in this build

- **QR join flow** — one experiment code and QR for the room. Participants open `/join/CODE`; each browser gets its own anonymous slot (`Participant 01`, `Participant 02`, …).
- **Independent sessions** — every participant has a separate shuffled clip order, event stream, progress row, and frozen prediction snapshot.
- **Organizer control room at `/admin`** — no password screen. Shows the QR and join link, joined / watching / completed / not-started counts, live per-participant progress, current clip, watch time, interactions, individual results, aggregate results, and CSV export.
- **Round controls** — generate a new round, start/resume, pause, close to new joins, show/hide the QR, and reset only after typed confirmation.
- **Projector results at `/present/:experimentId`** — six predictions with outcome badges (including BOTH and INCONCLUSIVE), engagement comparison charts, evidence, animated reveal, and live auto-follow of the newest completed participant.
- **Participant isolation** — QR-created sessions are bound to a random browser token. A participant cannot read or modify another participant's session, events, predictions, or verification.
- **Frozen results stay frozen** — predictions are created once on completion. Verification is stored separately and never changes the snapshot.

---

## Quick start (Windows)

Requirements:

- Python 3.10+
- Node.js 18+
- FFmpeg on `PATH` **only** if you want the app to generate placeholder clips

From this folder:

```bat
start.bat
```

The script checks Python and Node, creates `.venv`, installs backend and frontend dependencies, generates any missing placeholder clips, initialises SQLite, builds the frontend when needed, starts the API on `0.0.0.0:8000`, and opens the organizer console using the machine's LAN address when one is available.

Typical URLs:

```
Organizer console:  http://<your-lan-ip>:8000/admin
Participant join:   http://<your-lan-ip>:8000/join/V8FB5F
Projector:          http://<your-lan-ip>:8000/present/1
```

Press `Ctrl+C` in the start window to stop the server.

> **Phones must not use `127.0.0.1`.** That address points at the phone itself. Open the organizer console using your computer's LAN address (for example `http://192.168.1.20:8000/admin`) so the generated QR points there, or set `BEHAVIORAL_PUBLIC_URL` to your deployed domain. The admin console warns you when it detects a loopback join URL. Allow inbound TCP 8000 through the Windows firewall if phones cannot connect.

### Manual start (any OS)

```bash
python -m venv .venv

# Windows:
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
# macOS/Linux:
# .venv/bin/python -m pip install -r backend/requirements.txt

python scripts/generate_demo_videos.py   # optional placeholder clips

python -c "from backend.config import Settings; from backend.database import create_engine_for, create_session_factory, init_db; from backend.video_discovery import seed_videos; s=Settings.from_env(); e=create_engine_for(s.db_path); init_db(e); db=create_session_factory(e)(); seed_videos(db, s.videos_dir); db.close()"

cd frontend
npm install
npm run build
cd ..

# Use 0.0.0.0 when participants join from phones on the same network:
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Open `http://127.0.0.1:8000/admin` for the organizer console.

### Development mode

Run the API and Vite separately:

```bash
.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

```bash
cd frontend
npm run dev -- --host 0.0.0.0
```

Open `http://127.0.0.1:5173`. Vite proxies `/api`, `/videos`, and `/ws` to the API.

---

## The participant flow

1. **Scan the organizer's QR** or open the short join link.
2. **Receive one anonymous slot** for this browser. No name, login, or account. Refreshing or reopening the link resumes the same slot.
3. **Read the protocol and consent.** Nothing is recorded until the participant presses **Start experiment**.
4. **Scroll a randomised reel of 15 full-screen clips** with `Video 1 of 15` progress. The order is shuffled independently for every participant.
5. **Interact naturally** — watch, complete, pause, replay, like, dislike, skip, scroll. Every event is tied to that participant and that experiment.
6. **Finish** when the final clip ends or by pressing **Finish experiment** after reaching the last clip. The backend computes and freezes one prediction snapshot.
7. **See the reveal** — six preference pairs, each classified as strong, moderate, both, or inconclusive, with credible intervals, evidence, relevant clips, and uncertainty notes.
8. **Optionally answer six verification questions.** Answers are stored separately and never update the frozen prediction.

The participant dashboard and prediction data are locked until the session reaches a terminal state. Scrolling to video 15 alone does not unlock them; the final clip must end or the participant must explicitly finish after reaching it.

---

## Organizer console (`/admin`)

The console opens directly with no auth screen, as requested for this local demo. It provides:

- QR code, join link, and short experiment code generated from the current request origin (or `BEHAVIORAL_PUBLIC_URL`).
- Live counts: joined, watching/finalizing, completed/verified, and not started.
- A live participant table with participant number, anonymous name, progress, current clip, status, watch time, likes/dislikes/replays/pauses, and result readiness.
- WebSocket updates with a polling fallback when the socket is unavailable.
- Individual frozen result modal with all six predictions and verification comparison.
- Aggregate view limited to completed participants.
- CSV export with one row per participant plus every pair's prediction and verification columns.
- Round controls: new round, start/resume, pause, close, show/hide QR, and reset. Reset requires typing `RESET` and permanently deletes that round's participants, events, and predictions.

The projector page at `/present/:experimentId` can be opened in a second window for the room. `?mode=aggregate` opens the group view directly; `?participant=<id>` pins a specific participant.

---

## API overview

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health |
| `GET` | `/api/join/{code}` | Public experiment info for a join code |
| `POST` | `/api/join/{code}` | Register or resume one anonymous participant by browser token |
| `POST` | `/api/session/{id}/start` | Start a registered participant after consent |
| `GET` | `/api/session/{id}` | Participant's own session and clip order |
| `POST` | `/api/events` | Record an interaction event |
| `POST` | `/api/session/{id}/complete` | Idempotently finalize and freeze predictions |
| `GET` | `/api/session/{id}/predictions` | Frozen predictions after completion |
| `POST` | `/api/session/{id}/verify` | Store verification answers separately |
| `GET` | `/api/session/{id}/analytics` | Participant dashboard analytics after completion |
| `GET` | `/api/admin/experiments` | Experiment list, active round, counts, join URL |
| `POST` | `/api/admin/experiments` | Create a new draft round |
| `GET` | `/api/admin/experiments/{id}` | Live snapshot and per-participant progress |
| `POST` | `/api/admin/experiments/{id}/start` | Start or resume a round |
| `POST` | `/api/admin/experiments/{id}/pause` | Pause new joins and starts |
| `POST` | `/api/admin/experiments/{id}/close` | Close the round permanently |
| `POST` | `/api/admin/experiments/{id}/reset` | Delete round data; requires `{"confirm": true}` |
| `GET` | `/api/admin/experiments/{id}/results` | Aggregate completed-only results |
| `GET` | `/api/admin/experiments/{id}/export.csv` | CSV export |
| `GET` | `/api/admin/participants/{id}/result` | Individual frozen result for the organizer |
| `WS` | `/ws/admin/experiments/{id}` | Live organizer snapshot stream |

QR-created participant routes require the `X-Participant-Token` header. The token is generated in the participant's browser, stored locally, and never displayed in the UI. Legacy standalone sessions created by earlier builds have no token and remain accessible only by their unguessable UUID.

---

## Data model

| Entity | Table | Notes |
| --- | --- | --- |
| Experiment | `experiments` | Round code, title, status (`DRAFT`/`ACTIVE`/`PAUSED`/`CLOSED`), participant counter, timestamps |
| Participant | `sessions` | Anonymous participant slot; experiment, sequential number, display name, browser token, lifecycle state, shuffled clip order |
| Video | `videos` | Fifteen catalogue clips and pair metadata |
| Interaction event | `events` | Participant, experiment, optional video, event type, JSON payload, unique client event ID |
| Feature snapshot | `feature_snapshots` | Derived features captured during finalization |
| Prediction | `prediction_snapshots` | Exactly one frozen snapshot per participant, unique constraint |
| Verification | `actual_preferences` | One row per pair per participant, stored separately from predictions |

All new interaction rows copy both `session_id` and `experiment_id`. The SQLite schema is ordinary relational SQL and can be migrated to PostgreSQL without changing application behaviour.

### Isolation and integrity rules

- Joining is idempotent per browser token inside a round; refreshing does not create a second participant.
- Participant numbers are allocated under a per-experiment lock and protected by a unique `(experiment_id, participant_number)` constraint.
- Tokens are compared with `secrets.compare_digest`; cross-participant reads and writes return `403`.
- Events must belong to the participant's own shuffled clip order.
- Duplicate client event IDs are rejected by a unique constraint and returned idempotently.
- Finalization is idempotent under a per-session lock; retries return the existing snapshot.
- Prediction snapshots are unique per participant and immutable after freezing.
- Aggregate results include terminal participants with a frozen snapshot only; partial sessions are excluded.
- No prediction is presented as validated psychology or a real-world probability.

---

## The six preference pairs

| Pair | Left clip | Right clip |
| --- | --- | --- |
| Cats vs Dogs | `cat.mp4` | `dog.mp4` |
| Mountains vs Beaches | `mountain.mp4` | `beach.mp4` |
| Gaming vs Reading | `gaming.mp4` | `reading.mp4` |
| City vs Nature | `city.mp4` | `nature.mp4` |
| Adventure vs Relaxation | `adventure.mp4` | `relaxation.mp4` |
| Technology vs Art | `technology.mp4` | `art.mp4` |

Three neutral clips (`food.mp4`, `driving.mp4`, `satisfying.mp4`) provide a mixed baseline and are not part of a pair.

---

## Replacing the demo videos

The repository ships with locally generated abstract placeholder MP4s so every slot loads immediately. They are **not** real experiment stimuli.

Replace them with your own portrait clips using exactly these filenames in `videos/`:

```
cat.mp4          dog.mp4
mountain.mp4     beach.mp4
gaming.mp4       reading.mp4
city.mp4         nature.mp4
adventure.mp4    relaxation.mp4
technology.mp4   art.mp4
food.mp4         driving.mp4
satisfying.mp4
```

Restart the API after changing files so the catalogue and availability flags are refreshed.

---

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `BEHAVIORAL_DB_PATH` | `data/behavioral.db` | SQLite database path |
| `BEHAVIORAL_VIDEOS_DIR` | `videos/` | Clip directory |
| `BEHAVIORAL_FRONTEND_DIST` | `frontend/dist` | Production frontend build |
| `BEHAVIORAL_PUBLIC_URL` | empty | Canonical public origin used in QR/join links, e.g. `https://study.example.edu` |

When `BEHAVIORAL_PUBLIC_URL` is unset, join URLs are derived from the request's forwarded host or browser origin, never hardcoded to localhost.

---

## Testing

Backend tests cover the lifecycle, gating, immutable snapshots, participant isolation, round controls, CSV output, live snapshots, and five simultaneous participants:

```bash
.venv\Scripts\python.exe -m pytest backend/tests -q
```

Frontend production build:

```bash
cd frontend
npm run build
```

The multi-participant tests include:

- concurrent joins allocating `Participant 01` through `Participant 05` without duplicates;
- cross-token read/write/finalize attempts returning `403`;
- draft, paused, and closed rounds rejecting new joins;
- five completed participants producing five independent snapshots and correct aggregates while a sixth unfinished participant is excluded;
- verification stored separately without mutating frozen predictions;
- CSV export and WebSocket live snapshots.

---

## Architecture

```
backend/
├─ main.py                  FastAPI app, static frontend, WebSocket router
├─ models.py                Experiment, ParticipantSession, Event, Video,
│                           PredictionSnapshot, ActualPreference, FeatureSnapshot
├─ experiment_service.py    join, numbering, live snapshot, aggregates, CSV
├─ session_service.py       lifecycle, token access, finalization, verification
├─ intelligence/            signal extraction, features, Bayesian engine
├─ routes/
│  ├─ join.py               public join + registration
│  ├─ sessions.py           participant session lifecycle
│  ├─ events.py             idempotent event ingestion
│  ├─ predictions.py        gated frozen predictions + verification
│  ├─ analytics.py          participant analytics and legacy admin views
│  └─ admin.py              organizer rounds, results, CSV, live WebSocket
└─ tests/                   lifecycle, gating, and multi-participant tests

frontend/src/
├─ pages/
│  ├─ Welcome.jsx           project home + join-code entry
│  ├─ Join.jsx              QR landing, anonymous slot, consent, start
│  ├─ Feed.jsx              independent 15-clip reel
│  ├─ Learning.jsx          finalization animation
│  ├─ Results.jsx           participant's own frozen reveal
│  ├─ Verification.jsx      six self-check questions
│  └─ Present.jsx           projector: individual + group, live auto-follow
├─ components/
│  ├─ AdminDashboard.jsx    organizer control room, QR, live progress
│  ├─ PredictionCard.jsx    frozen pair card with evidence
│  └─ VideoFeed.jsx         full-screen reel and tracking
└─ services/api.js          API client, per-participant token storage
```

The Bayesian engine, signal extraction, feature construction, and scikit-learn exploration are unchanged from the earlier single-participant build.

---

## Troubleshooting

**The QR points at `127.0.0.1`.** Reopen the organizer console from the computer's LAN address, or set `BEHAVIORAL_PUBLIC_URL` to the public origin. The console displays a warning when the join URL is loopback.

**Phones cannot connect.** Ensure the server binds `0.0.0.0`, both devices are on the same network, and inbound TCP 8000 is allowed by the firewall. Guest Wi-Fi networks often block device-to-device traffic.

**`Live polling` instead of `WebSocket live`.** A proxy or network path is blocking WebSockets. The dashboard still refreshes every few seconds; the data is the same.

**A participant sees `403` after clearing browser storage.** The session token is gone. The participant can scan again for a new anonymous slot; the old session remains isolated and is not exposed.

**Reset deleted a round.** Reset is intentionally destructive and requires typed confirmation. Create a new round for the next group.

**No face or emotion analysis.** The build deliberately uses visible playback and interaction signals only. There is no camera, microphone, or paid inference API.

---

## GitHub

The intended repository is `https://github.com/vaibhavmv19/ai.git`. Public hosting requires the backend and SQLite data to be deployed together; set `BEHAVIORAL_PUBLIC_URL` to the deployed origin so scanned QR codes resolve correctly.
