# Changelog

All notable changes to Downloader World are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Professional repository documentation: README, contributing guide,
  security policy, code of conduct, issue and pull-request templates
- Dependabot configuration; GitHub Actions CI workflow prepared (pending app workflow permission)
- YouTube Creator Backup hub: lawful guidance for creators to download
  their own videos via YouTube Studio / Google Takeout

### Changed
- Expanded `.gitignore` / `.dockerignore` hygiene and editor configuration

### Security
- Flagged the previously committed `.env` for rotation and history cleanup;
  real secrets must only live in host environment variables

## [2.0.0] — unreleased (preview)

Clean rebuild on the `rebuild/clean-v2` branch, verified on preview before
any production merge.

### Added
- Secure zero-dependency Node backend: host allowlist, private/metadata IP
  blocking, timeouts, size and concurrency caps, per-request temp folders,
  strict rate limits, sanitised errors, host-only logging
- Six genuine tool pages: Instagram, Facebook, TikTok, Pinterest, X, Reddit
- Real format/quality selection and MP3 extraction
- DMCA, privacy, terms, disclaimer, about, and contact pages
- Clean URLs with 301 redirects, sitemap, robots, branded 404
- Stubbed-extractor end-to-end test suite

### Fixed
- Site title placeholder (`__SITE_NAME__`) leaking into production pages
- Quality/format parameters being ignored by the download API

## [1.0.0]

- Initial public release: Node server serving static tool pages,
  yt-dlp-backed downloads, Docker deployment on Render
- Production switched to GitHub auto-deploy from `main`
