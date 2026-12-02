# NixOS Wallpapers

A static [GitHub Pages](https://pages.github.com/) gallery for browsing, previewing, and downloading NixOS wallpapers hosted on Cloudflare R2 (`https://pub-d0ecfdc15b434bff8362a4876c6f6b63.r2.dev`).

## Features

- **Lazy-loaded responsive grid** with NixOS-inspired dark/light themes
- **Search & category filtering** derived automatically from R2 folder prefixes
- **Lightbox preview** (`<dialog>`) with keyboard navigation (`←` / `→` / `Esc`), file size, and direct URL copy
- **One-click download** via `fetch` + `Blob` (with new-tab fallback if CORS is not yet configured)
- **Automated R2 sync** via GitHub Actions keeping `wallpapers.json` up to date

## Setup

### 1. Cloudflare R2 CORS Policy

For one-click downloads to save files directly with their original filenames from GitHub Pages, add a CORS rule in **Cloudflare Dashboard → R2 → `nixos-wallpapers` → Settings → CORS Policy**:

```json
[
  {
    "AllowedOrigins": [
      "https://<your-github-username>.github.io",
      "http://localhost:8080"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3600
  }
]
```

### 2. GitHub Repository Secrets (for Automated Sync)

Create a **Read-Only** R2 API token in Cloudflare Dashboard (**R2 → Manage R2 API Tokens**) scoped to the `nixos-wallpapers` bucket, then add these secrets in **GitHub Repository → Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `R2_ACCESS_KEY_ID` | Your R2 S3 Access Key ID |
| `R2_SECRET_ACCESS_KEY` | Your R2 S3 Secret Access Key |
| `R2_ENDPOINT` | `https://f5a7e7c5f1224af53fcb960d0b4f79d5.r2.cloudflarestorage.com` |
| `R2_BUCKET` | `nixos-wallpapers` |
| `R2_PUBLIC_URL` | `https://pub-d0ecfdc15b434bff8362a4876c6f6b63.r2.dev` |

Once configured, run the **Sync Wallpapers** workflow manually from the **Actions** tab (it also runs automatically every day at 00:00 UTC).

### 3. Local Development

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
