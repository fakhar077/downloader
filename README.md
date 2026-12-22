# Downloader World

Free tool to save public media you own or have permission to use, from
Instagram, Facebook, TikTok, Pinterest, X, Reddit and YouTube links.
Private/login-only/paywalled/DRM content is not supported.

## Run locally
Requires Node >=18, yt-dlp and ffmpeg on PATH.
`npm start` then open http://localhost:3000
`npm test`

## Deploy
Render web service, Docker runtime (see Dockerfile / render.yaml).
Set env vars in Render: CONTACT_EMAIL, GA_MEASUREMENT_ID,
ADSENSE_CLIENT_ID (optional), SITE_URL, MAX_BYTES.
