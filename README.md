<div align="center">

# Downloader World

**Save public media you own or have permission to use — fast, clean, and lawful by design.**

[![Website](https://img.shields.io/badge/website-downloader--world.com-2563eb?style=flat-square)](https://www.downloader-world.com/)
[![Preview](https://img.shields.io/badge/preview-v2%20rebuild-7c3aed?style=flat-square)](https://downloader-world-preview.onrender.com/)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Last commit](https://img.shields.io/github/last-commit/fakhar077/downloader?style=flat-square)](https://github.com/fakhar077/downloader/commits)

[Live site](https://www.downloader-world.com/) · [v2 preview](https://downloader-world-preview.onrender.com/) · [Report a bug](https://github.com/fakhar077/downloader/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/fakhar077/downloader/issues/new?template=feature_request.yml)

</div>

---

## What is Downloader World?

Downloader World is a lightweight web app for saving **public** social-media
videos and audio that you own or have permission to use. Paste a public link,
choose a quality or MP3, and download — no account, no installs.

It is deliberately **lawful by design**:

- ✅ Public links only, from an enforced host allowlist
- ✅ Content you own or are licensed / permitted to save
- ❌ No private, login-only, paywalled, or DRM-protected content
- ❌ No authentication bypass, cookie tricks, or bot-evasion workarounds
- ❌ No fake results — if a platform blocks the server, the app says so plainly

## Tool pages

| Platform | Page |
| --- | --- |
| Instagram | `/instagram-downloader` |
| Facebook | `/facebook-downloader` |
| TikTok | `/tiktok-downloader` |
| Pinterest | `/pinterest-downloader` |
| X (Twitter) | `/x-downloader` |
| Reddit | `/reddit-downloader` |
| YouTube | Creator-backup guidance for downloading **your own** videos via YouTube Studio / Google Takeout |

> Platform availability depends on each platform's rules for public access.
> Some platforms block datacenter IPs or require login; those cases return a
> clear, specific error instead of a broken download.

## Highlights

- **Zero-dependency Node.js server** — no framework, fast cold starts
- **Security-first backend** — host allowlist, private/metadata IP blocking,
  URL validation, timeouts, size and concurrency caps, per-request temp
  folders, strict rate limits, sanitised errors, host-only logging
- **Real format selection** — honoured quality choices and MP3 extraction
- **SEO-ready** — unique tool pages, clean URLs with 301s, sitemap, robots,
  Open Graph / Twitter cards, structured data
- **Trust pages included** — About, Contact, Privacy, Terms, Disclaimer, DMCA
- **Tested** — stubbed-extractor end-to-end test suite, no network required

## Tech stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js ≥ 18 (zero npm dependencies in v2) |
| Media engine | [yt-dlp](https://github.com/yt-dlp/yt-dlp) + ffmpeg |
| Frontend | Static HTML / CSS / vanilla JS in `public/` |
| Deployment | Docker on Render (Hetzner migration planned) |
| CI | GitHub Actions workflow prepared (pending app workflow permission) |

## Quick start

Requirements: Node.js ≥ 18, plus `yt-dlp` and `ffmpeg` on your `PATH`.

```bash
git clone https://github.com/fakhar077/downloader.git
cd downloader
git checkout rebuild/clean-v2   # v2 rebuild branch
npm start                       # http://localhost:3000
```

Run the tests (uses a stub extractor — no network needed):

```bash
npm test
```

## Configuration

Copy the names from [`.env.example`](.env.example) into your host's
environment settings. **Never commit real secrets.**

| Variable | Purpose |
| --- | --- |
| `SITE_NAME` | Display name (default: Downloader World) |
| `SITE_URL` | Canonical site URL |
| `CONTACT_EMAIL` | Public contact email shown on the site |
| `GA_MEASUREMENT_ID` | Optional Google Analytics 4 ID |
| `ADSENSE_CLIENT_ID` | Optional Google AdSense client ID |
| `ALLOWED_HOSTS` | Optional extra host restrictions |
| `MAX_BYTES` | Maximum download size (e.g. `200M`) |
| `MAX_CONCURRENT_DOWNLOADS` | Concurrency cap (default: `2`) |

## Project structure

```text
.
├── public/          # Static pages, styles, client JS, SEO files
├── src/server.js    # Zero-dependency Node server + download API
├── test/            # End-to-end tests with a stubbed extractor
├── Dockerfile       # Production container (Node + Python + yt-dlp + ffmpeg)
├── render.yaml      # Render service definition
└── .env.example     # Configuration template (no secrets)
```

## Deployment

The production service deploys from GitHub via Docker. The v2 rebuild is
developed on the `rebuild/clean-v2` branch and verified on a preview URL
before any production merge — production is never changed untested.

## Status & roadmap

- [x] Secure v2 backend + six tool pages (preview)
- [x] SEO, DMCA, and trust pages
- [x] YouTube Creator Backup hub (lawful own-video downloads)
- [ ] Production merge after preview verification
- [ ] Paid hosting migration (no free-tier spin-down)
- [ ] Analytics + AdSense once IDs are configured

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Please keep contributions lawful: no bypasses for private, paywalled, or
DRM-protected content will be accepted.

Found a security issue? Please follow [SECURITY.md](SECURITY.md) instead of
opening a public issue.

## Legal

Use Downloader World only for content you own or have permission to save.
Respect each platform's Terms of Service and the rights of creators.
See the site's Terms, Privacy Policy, Disclaimer, and DMCA pages for details.

---

<div align="center">

Built by [Fakhar Asif](https://github.com/fakhar077) · [downloader-world.com](https://www.downloader-world.com/)

⭐ If this project helps you, a star is appreciated — it helps others find it.

</div>
