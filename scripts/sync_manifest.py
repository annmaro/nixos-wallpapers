#!/usr/bin/env python3
"""Sync wallpapers.json (and static video thumbnails) from a Cloudflare R2 bucket."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import boto3
from botocore.config import Config

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif"}
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".mkv", ".m4v"}
DEFAULT_ENDPOINT = "https://f5a7e7c5f1224af53fcb960d0b4f79d5.r2.cloudflarestorage.com"
DEFAULT_BUCKET = "nixos-wallpapers"
DEFAULT_PUBLIC_URL = "https://pub-d0ecfdc15b434bff8362a4876c6f6b63.r2.dev"

ROOT_DIR = Path(__file__).resolve().parent.parent
THUMBS_DIR = ROOT_DIR / "thumbs"


def require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        print(f"Missing required environment variable: {name}", file=sys.stderr)
        sys.exit(1)
    return value


def thumb_relpath(key: str, etag: str) -> str:
    """Deterministic thumbnail path keyed by object key and ETag."""
    digest = hashlib.sha256(f"{key}:{etag}".encode("utf-8")).hexdigest()[:16]
    return f"thumbs/{digest}.webp"


def generate_video_thumbnail(client, bucket: str, key: str, dest: Path) -> bool:
    """Extract a single static WebP frame from a video object via presigned URL."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    presigned_url = client.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=300,
    )

    for seek in ("1", "0"):
        cmd = [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-ss",
            seek,
            "-i",
            presigned_url,
            "-frames:v",
            "1",
            "-vf",
            "scale='min(800,iw)':-2",
            "-c:v",
            "libwebp",
            "-quality",
            "80",
            str(dest),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode == 0 and dest.exists() and dest.stat().st_size > 0:
            return True

    print(f"Warning: failed to generate thumbnail for {key}", file=sys.stderr)
    if dest.exists():
        dest.unlink()
    return False


def list_wallpapers(client, bucket: str) -> tuple[list[dict], set[str]]:
    """Return sorted wallpaper metadata entries and the set of active thumbnail paths."""
    paginator = client.get_paginator("list_objects_v2")
    items: list[dict] = []
    active_thumbs: set[str] = set()

    for page in paginator.paginate(Bucket=bucket):
        for obj in page.get("Contents", []):
            key = obj["Key"]
            if key.endswith("/"):
                continue

            suffix = Path(key).suffix.lower()
            is_image = suffix in IMAGE_EXTENSIONS
            is_video = suffix in VIDEO_EXTENSIONS
            if not (is_image or is_video):
                continue

            parts = key.split("/")
            category = parts[0] if len(parts) > 1 else ""
            entry: dict = {
                "key": key,
                "name": parts[-1],
                "category": category,
                "type": "video" if is_video else "image",
                "size": int(obj.get("Size", 0)),
            }

            if is_video:
                etag = str(obj.get("ETag", "")).strip('"')
                rel_thumb = thumb_relpath(key, etag)
                dest = ROOT_DIR / rel_thumb
                if dest.exists() or generate_video_thumbnail(client, bucket, key, dest):
                    entry["thumb"] = rel_thumb
                    active_thumbs.add(rel_thumb)

            items.append(entry)

    items.sort(key=lambda entry: entry["key"].lower())
    return items, active_thumbs


def prune_stale_thumbs(active_thumbs: set[str]) -> None:
    """Remove orphaned thumbnail files no longer referenced by wallpapers.json."""
    if not THUMBS_DIR.exists():
        return
    for path in THUMBS_DIR.glob("*.webp"):
        rel = f"thumbs/{path.name}"
        if rel not in active_thumbs:
            path.unlink()


def main() -> None:
    access_key = require_env("R2_ACCESS_KEY_ID")
    secret_key = require_env("R2_SECRET_ACCESS_KEY")
    endpoint = os.environ.get("R2_ENDPOINT", DEFAULT_ENDPOINT).strip() or DEFAULT_ENDPOINT
    bucket = os.environ.get("R2_BUCKET", DEFAULT_BUCKET).strip() or DEFAULT_BUCKET
    public_url = (
        os.environ.get("R2_PUBLIC_URL", DEFAULT_PUBLIC_URL).strip() or DEFAULT_PUBLIC_URL
    ).rstrip("/")

    client = boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )

    wallpapers, active_thumbs = list_wallpapers(client, bucket)
    prune_stale_thumbs(active_thumbs)

    manifest = {
        "baseUrl": public_url,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "wallpapers": wallpapers,
    }

    output_path = ROOT_DIR / "wallpapers.json"
    output_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(wallpapers)} wallpapers ({len(active_thumbs)} video thumbs) to {output_path}")


if __name__ == "__main__":
    main()
