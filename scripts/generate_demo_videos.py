from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
VIDEOS = ROOT / "videos"

# Palette choices are deliberately abstract. They are local placeholders only;
# replace them with your own semantic 9:16 clips for a real experiment.
CLIPS = [
    ("cat.mp4", ["0x1b0d0a", "0xff7a59", "0xf5e6c8"], 12, "spiral", 0.045),
    ("dog.mp4", ["0x07141f", "0x5db9ff", "0xf2e9d8"], 18, "radial", 0.035),
    ("mountain.mp4", ["0x0b1320", "0x7fa7c9", "0xe8f1f5"], 24, "linear", 0.028),
    ("beach.mp4", ["0x032b2d", "0x4fd1c5", "0xffe8c2"], 30, "circular", 0.040),
    ("gaming.mp4", ["0x0b0618", "0x8b5cf6", "0x22d3ee"], 36, "spiral", 0.060),
    ("reading.mp4", ["0x1a1108", "0x9a6b3f", "0xf2dfb8"], 42, "linear", 0.022),
    ("city.mp4", ["0x050914", "0x1e3a8a", "0xffb703"], 48, "square", 0.050),
    ("nature.mp4", ["0x06140c", "0x2f9e44", "0xc7f9cc"], 54, "radial", 0.033),
    ("adventure.mp4", ["0x1a0705", "0xf97316", "0xffd166"], 60, "circular", 0.055),
    ("relaxation.mp4", ["0x0b1026", "0x8ecae6", "0xe0c3fc"], 66, "linear", 0.020),
    ("technology.mp4", ["0x030712", "0x06b6d4", "0x67e8f9"], 72, "square", 0.052),
    ("art.mp4", ["0x170617", "0xec4899", "0xfde047"], 78, "spiral", 0.047),
    ("food.mp4", ["0x1a0b06", "0xef4444", "0xfde68a"], 84, "radial", 0.038),
    ("driving.mp4", ["0x05030f", "0x6d28d9", "0xf43f5e"], 90, "linear", 0.058),
    ("satisfying.mp4", ["0x0b1020", "0x22d3ee", "0xf472b6"], 96, "circular", 0.042),
]


def generate() -> int:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("ffmpeg was not found. Add your own MP4 files to videos/ instead.")
        return 1
    VIDEOS.mkdir(parents=True, exist_ok=True)
    for filename, colors, seed, kind, speed in CLIPS:
        target = VIDEOS / filename
        if target.exists() and target.stat().st_size > 1024:
            print(f"keep  {filename}")
            continue
        source = (
            f"gradients=s=540x960:"
            f"c0={colors[0]}:c1={colors[1]}:c2={colors[2]}:nb_colors=3:"
            f"seed={seed}:duration=8:speed={speed}:type={kind}:rate=30"
        )
        command = [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            source,
            "-vf",
            (
                "hue=H=0.06*sin(2*PI*t/8),"
                "noise=alls=4:allf=t+u,"
                "vignette=PI/5,"
                "eq=saturation=1.08:contrast=1.04,"
                "format=yuv420p"
            ),
            "-t",
            "8",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "25",
            "-movflags",
            "+faststart",
            str(target),
        ]
        print(f"build {filename}")
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode != 0:
            print(result.stderr, file=sys.stderr)
            return result.returncode
    return 0


if __name__ == "__main__":
    raise SystemExit(generate())
