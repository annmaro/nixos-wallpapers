#!/usr/bin/env python3
"""Sync wallpapers.json from a Cloudflare R2 bucket via the S3-compatible API."""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import boto3
from botocore.config import Config

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif"}
DEFAULT_ENDPOINT = "https://f5a7e7c5f1224af53fcb960d0b4f79d5.r2.cloudflarestorage.com"
DEFAULT_BUCKET = "nixos-wallpapers"
DEFAULT_PUBLIC_URL = "https://pub-d0ecfdc15b434bff8362a4876c6f6b63.r2.dev"


def require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        print(f"Missing required environment variable: {name}", file=sys.stderr)
        sys.exit(1)
    return value


def list_wallpapers(client, bucket: str) -> list[dict]:
    """Return sorted wallpaper metadata entries for all image objects in the bucket."""
    paginator = client.get_paginator("list_objects_v2")
    items: list[dict] = []

    for page in paginator.paginate(Bucket=bucket):
        for obj in page.get("Contents", []):
            key = obj["Key"]
            if key.endswith("/"):
                continue

            suffix = Path(key).suffix.lower()
            if suffix not in IMAGE_EXTENSIONS:
                continue

            parts = key.split("/")
            category = parts[0] if len(parts) > 1 else ""

            items.append(
                {
                    "key": key,
                    "name": parts[-1],
                    "category": category,
                    "size": int(obj.get("Size", 0)),
                }
            )

    items.sort(key=lambda entry: entry["key"].lower())
    return items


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

    wallpapers = list_wallpapers(client, bucket)
    manifest = {
        "baseUrl": public_url,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "wallpapers": wallpapers,
    }

    output_path = Path(__file__).resolve().parent.parent / "wallpapers.json"
    output_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(wallpapers)} wallpapers to {output_path}")


if __name__ == "__main__":
    main()
