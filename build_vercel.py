"""Vercel build step for the React frontend.

Vercel detects the FastAPI app in ``main.py`` and runs the whole app as a single
function, so there is no static output directory to configure. The study UI
still has to be compiled, and ``backend.main`` serves it from
``frontend/dist``; this script produces that bundle before the function is
packaged and its ``assets`` mount is promoted to the CDN.

Vercel builds with ``NODE_ENV=production`` in the environment, which makes
``npm ci`` skip ``devDependencies`` -- and Vite lives there. The install below
forces dev packages, and the build is invoked through the local Vite binary so
a missing or unlinked ``node_modules/.bin`` cannot break it.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
DIST = FRONTEND / "dist"
DIST_INDEX = DIST / "index.html"
VITE_BIN = FRONTEND / "node_modules" / "vite" / "bin" / "vite.js"


def run(*args: str, cwd: Path = FRONTEND) -> None:
    print("+ " + " ".join(args), flush=True)
    subprocess.run(args, cwd=cwd, check=True)


def build_env() -> dict[str, str]:
    env = dict(os.environ)
    # Vite still emits a production bundle with this set, and it keeps npm from
    # dropping the devDependencies the build needs.
    env["NODE_ENV"] = "production"
    env["NPM_CONFIG_PRODUCTION"] = "false"
    env["NPM_CONFIG_INCLUDE"] = "dev"
    return env


def main() -> int:
    if not (FRONTEND / "package.json").exists():
        print(f"No frontend project at {FRONTEND}", file=sys.stderr)
        return 1

    npm = shutil.which("npm")
    if npm is None:
        print("npm is not available in the build environment", file=sys.stderr)
        return 1

    env = build_env()
    for tool in ("node", "npm"):
        path = shutil.which(tool)
        print(f"{tool}: {path}", flush=True)
    subprocess.run(["node", "--version"], cwd=FRONTEND, check=False)
    subprocess.run([npm, "--version"], cwd=FRONTEND, check=False)
    print(f"NODE_ENV={env['NODE_ENV']}", flush=True)

    run(npm, "ci", "--include=dev", "--no-audit", "--no-fund", "--loglevel=error")

    if not VITE_BIN.exists():
        print(f"Vite was not installed at {VITE_BIN}", file=sys.stderr)
        installed = FRONTEND / "node_modules"
        if installed.exists():
            entries = sorted(p.name for p in installed.iterdir())[:40]
            print(f"node_modules entries: {entries}", file=sys.stderr)
        return 1

    run("node", str(VITE_BIN), "build", cwd=FRONTEND)

    if not DIST_INDEX.exists():
        print(f"Frontend build produced no {DIST_INDEX}", file=sys.stderr)
        return 1

    print(f"Frontend ready at {DIST_INDEX}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
