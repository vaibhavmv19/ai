"""Vercel build step for the React frontend.

Vercel detects the FastAPI app in ``main.py`` and runs the whole app as a single
function, so there is no static output directory to configure. The study UI
still has to be compiled, and ``backend.main`` serves it from
``frontend/dist``; this script produces that bundle before the function is
packaged and its ``assets`` mount is promoted to the CDN.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
DIST_INDEX = FRONTEND / "dist" / "index.html"


def run(*args: str) -> None:
    print("+ " + " ".join(args), flush=True)
    subprocess.run(args, cwd=FRONTEND, check=True)


def main() -> int:
    if not (FRONTEND / "package.json").exists():
        print(f"No frontend project at {FRONTEND}", file=sys.stderr)
        return 1

    npm = shutil.which("npm")
    if npm is None:
        print("npm is not available in the build environment", file=sys.stderr)
        return 1

    run(npm, "ci", "--no-audit", "--no-fund")
    run(npm, "run", "build")

    if not DIST_INDEX.exists():
        print(f"Frontend build produced no {DIST_INDEX}", file=sys.stderr)
        return 1

    print(f"Frontend ready at {DIST_INDEX}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
