"""Build the study UI for the Vercel FastAPI deployment.

Vercel serves ``main.py`` as a single function and configures no static output
directory, so the Vite bundle has to be produced here; ``backend.main`` serves
it from ``frontend/dist``.

``--include=dev`` is required: Vercel builds with ``NODE_ENV=production``, where
``npm ci`` would otherwise skip Vite, which lives in devDependencies.
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

FRONTEND = Path(__file__).resolve().parent / "frontend"


def main() -> int:
    # Resolve the executable so the Windows npm.cmd shim works too.
    npm = shutil.which("npm") or "npm"
    subprocess.run(
        [npm, "ci", "--include=dev", "--no-audit", "--no-fund"],
        cwd=FRONTEND,
        check=True,
    )
    subprocess.run([npm, "run", "build"], cwd=FRONTEND, check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
