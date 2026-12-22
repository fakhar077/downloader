'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = parseInt(process.env.PORT || '3000', 10);
const SITE_NAME = process.env.SITE_NAME || 'Downloader World';
const SITE_URL = (process.env.SITE_URL || 'https://www.downloader-world.com').replace(/\/$/, '');
const CONTACT_EMAIL = process.env.CONTACT_EMAIL || '';
const GA_ID = process.env.GA_MEASUREMENT_ID || '';
const ADSENSE_ID = process.env.ADSENSE_CLIENT_ID || '';
const MAX_BYTES = process.env.MAX_BYTES || '200M';
const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT_DOWNLOADS || '2', 10);
const YTDLP = process.env.YTDLP_PATH || 'yt-dlp';
// yt-dlp's YouTube extractor needs a JS runtime + the EJS challenge solver
// (installed via the yt-dlp[default] pip extra in the Dockerfile). Node is
// already in the image because it runs this server. Set JS_RUNTIME=none to disable.
const JS_RUNTIME = process.env.JS_RUNTIME || 'node';
const INFO_TIMEOUT_MS = parseInt(process.env.INFO_TIMEOUT_MS || '60000', 10);
const DOWNLOAD_TIMEOUT_MS = parseInt(process.env.DOWNLOAD_TIMEOUT_MS || '420000', 10);

const DEFAULT_ALLOWED = [
  'instagram.com', 'instagr.am', 'facebook.com', 'fb.com', 'fb.watch',
  'tiktok.com', 'pinterest.com', 'pin.it',
  'x.com', 'twitter.com', 'reddit.com', 'redd.it',
  'youtube.com', 'youtu.be', 'youtube-nocookie.com'
];
const ALLOWED = (process.env.ALLOWED_HOSTS
  ? process.env.ALLOWED_HOSTS.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  : DEFAULT_ALLOWED);

const PAGES = {
  '/': 'index.html',
  '/about': 'about.html',
  '/contact': 'contact.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/disclaimer': 'disclaimer.html',
  '/dmca': 'dmca.html',
  '/instagram-downloader': 'instagram-downloader.html',
  '/facebook-downloader': 'facebook-downloader.html',
  '/tiktok-downloader': 'tiktok-downloader.html',
  '/pinterest-downloader': 'pinterest-downloader.html',
  '/x-downloader': 'x-downloader.html',
  '/reddit-downloader': 'reddit-downloader.html'
};
const LEGACY = {
  '/index.html': '/', '/about.html': '/about', '/contact.html': '/contact',
  '/privacy.html': '/privacy', '/terms.html': '/terms', '/disclaimer.html': '/disclaimer',
  '/dmca.html': '/dmca'
};
const MIME = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png',
  '.jpg':'image/jpeg','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8',
  '.xml':'application/xml; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json'};

function isIpLiteral(host) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host.startsWith('[');
}
function hostAllowed(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host || isIpLiteral(host)) return false;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (host === 'metadata.google.internal') return false;
  return ALLOWED.some(d => {
    if (d.startsWith('*.')) { const base = d.slice(2); return host === base || host.endsWith('.' + base); }
    if (d.includes('*')) {
      const [pre] = d.split('.*');
      return host.startsWith(pre + '.') || host.includes('.' + pre + '.');
    }
    return host === d || host.endsWith('.' + d);
  });
}

// Users paste share-sheet text like "Check this out https://youtu.be/…?si=…"
// or a bare domain without a scheme. Pull the first URL out of whatever arrived.
function extractUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^https?:\/\//i.test(text)) return text;
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (match) return match[0].replace(/[)\].,!?;:'"]+$/, '');
  const bare = text.match(/(?:www\.|m\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<>"']*)?/i);
  if (bare && !text.includes(' ')) return 'https://' + bare[0].replace(/[)\].,!?;:'"]+$/, '');
  return text;
}

const TRACKING_PARAMS = ['si', 'feature', 'igsh', 'igshid', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'ref_src', 's', 't'];
function normalizeUrl(u) {
  const host = u.hostname.toLowerCase();
  // YouTube share/shorts/live/embed links -> canonical watch URL, tracking stripped.
  const ytId = (host === 'youtu.be' && u.pathname.split('/').filter(Boolean)[0])
    || ((host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com'))
        && (u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{6,})/) || [])[1]);
  if (ytId) return new URL('https://www.youtube.com/watch?v=' + encodeURIComponent(ytId));
  if (host.endsWith('youtube.com') && u.pathname === '/watch' && u.searchParams.get('v')) {
    return new URL('https://www.youtube.com/watch?v=' + encodeURIComponent(u.searchParams.get('v')));
  }
  for (const key of [...u.searchParams.keys()]) {
    if (key.startsWith('utm_') || TRACKING_PARAMS.includes(key)) u.searchParams.delete(key);
  }
  u.hash = '';
  return u;
}

function validateUrl(raw) {
  let u;
  try { u = new URL(extractUrl(raw)); } catch { return { error: 'That does not look like a link. Paste the full public link to the post.' }; }
  if (!['http:', 'https:'].includes(u.protocol)) return { error: 'Only http(s) links are supported.' };
  if (u.username || u.password) return { error: 'Links with embedded credentials are not supported.' };
  const host = u.hostname.toLowerCase();
  const pinterest = /(^|\.)pinterest\.[a-z.]+$/.test(host);
  if (!pinterest && !hostAllowed(host)) {
    return { error: 'This site is not supported. Paste a public link from Instagram, Facebook, TikTok, Pinterest, X, Reddit or YouTube.' };
  }
  const normalized = normalizeUrl(u);
  return { url: normalized.toString(), host: normalized.hostname.toLowerCase() };
}

function platformName(host) {
  if (host.includes('youtube') || host === 'youtu.be') return 'YouTube';
  if (host.includes('instagram') || host === 'instagr.am') return 'Instagram';
  if (host.includes('facebook') || host === 'fb.watch' || host === 'fb.com') return 'Facebook';
  if (host.includes('tiktok')) return 'TikTok';
  if (host.includes('pinterest') || host === 'pin.it') return 'Pinterest';
  if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter')) return 'X';
  if (host.includes('reddit') || host === 'redd.it' || host.endsWith('.redd.it')) return 'Reddit';
  return 'That platform';
}

// Turn yt-dlp's stderr into a specific, honest message. The raw stderr and the
// submitted URL are never sent to the client or written to the logs.
function classifyError(stderr, host) {
  const s = String(stderr || '').toLowerCase();
  const platform = platformName(host);
  if (/sign in to confirm|not a bot|confirm you.?re not a bot|bot detection|po token|proof of origin/.test(s)) {
    return { category: 'platform-block', message: platform + ' is blocking automated requests from our server right now, so this link cannot be fetched here. We do not use accounts or cookies to get around that. Try a link from another supported platform, or try again later.' };
  }
  if (/login required|log in|login to|cookies|authentication|rate.?limit|too many requests|http error 429/.test(s)) {
    return { category: 'login-required', message: platform + ' is asking for a login or rate-limiting our server, so this link cannot be fetched here. We do not use accounts or cookies. Make sure the post is fully public, or try again later.' };
  }
  if (/private|this video is unavailable|video unavailable|removed|deleted|does not exist|not found|http error 404/.test(s)) {
    return { category: 'unavailable', message: 'That post appears to be private, deleted, or unavailable. Check that the link opens publicly in a private/incognito window, then try again.' };
  }
  if (/age.?restricted|age verification|sign in to confirm your age/.test(s)) {
    return { category: 'age-restricted', message: 'That video is age-restricted, so it cannot be fetched without an account. We do not use accounts or cookies.' };
  }
  if (/not available in your country|geo|region|blocked in your/.test(s)) {
    return { category: 'region', message: 'That post is not available in our server\u2019s region, so it cannot be fetched here.' };
  }
  if (/requested format is not available|no video formats|no formats/.test(s)) {
    return { category: 'no-format', message: 'No downloadable format was offered for that post. Try “Best available”, or a different link.' };
  }
  if (/file is larger than|too large|max-filesize/.test(s)) {
    return { category: 'too-large', message: 'That file is larger than our size limit. Choose a lower quality, or audio-only MP3.' };
  }
  if (/unsupported url|no suitable extractor/.test(s)) {
    return { category: 'unsupported', message: 'That kind of link is not supported. Paste a direct link to a public video post.' };
  }
  if (/timed out|timeout|connection|network|temporary failure|http error 5/.test(s)) {
    return { category: 'network', message: 'The platform took too long to respond. Please try again in a moment.' };
  }
  return { category: 'generic', message: 'Could not read that link. Make sure it is a direct link to a public post, then try again.' };
}

function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}
const buckets = new Map();
function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) { b = { count: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.count++;
  if (buckets.size > 10000) { for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k); }
  return b.count <= limit;
}

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' https://www.googletagmanager.com https://pagead2.googlesyndication.com https://*.googlesyndication.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "media-src 'self' blob:",
    "connect-src 'self' https://www.google-analytics.com https://*.googlesyndication.com",
    "frame-src https://googleads.g.doubleclick.net https://*.googlesyndication.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; '));
}
function sendJson(res, status, obj) {
  securityHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
// Native form downloads cannot show JSON errors in-page, so return a small
// branded HTML error with a way back instead of dumping raw JSON on the user.
function sendHtmlError(res, status, message) {
  securityHeaders(res);
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end('<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Download problem | ' + escapeHtml(SITE_NAME) + '</title>' +
    '<link rel="stylesheet" href="/assets/styles.css"></head><body><main class="prose">' +
    '<h1>That download did not work</h1><p>' + escapeHtml(message) + '</p>' +
    '<p><a class="btn-primary" href="/">Back to the downloader</a></p></main></body></html>');
}
function injectTokens(html) {
  let out = html
    .replaceAll('__SITE_NAME__', SITE_NAME)
    .replaceAll('__SITE_URL__', SITE_URL)
    .replaceAll('__CONTACT_EMAIL__', CONTACT_EMAIL || 'our contact page');
  if (GA_ID) {
    out = out.replaceAll('__GA_ID__', GA_ID);
  } else {
    out = out.replace(/<!--GA-->[\s\S]*?<!--\/GA-->/g, '');
  }
  if (ADSENSE_ID) {
    out = out.replaceAll('__ADSENSE_CLIENT__', ADSENSE_ID);
  } else {
    out = out.replace(/<!--ADSENSE-->[\s\S]*?<!--\/ADSENSE-->/g, '');
  }
  return out;
}
function serveFile(res, filePath, status = 200) {
  fs.readFile(filePath, (err, data) => {
    if (err) return serve404(res);
    const ext = path.extname(filePath).toLowerCase();
    securityHeaders(res);
    const cache = ext === '.html' ? 'public, max-age=300' : 'public, max-age=86400';
    res.writeHead(status, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache });
    if (ext === '.html' || ext === '.txt' || ext === '.xml') {
      res.end(injectTokens(data.toString('utf8')));
    } else res.end(data);
  });
}
function serve404(res) {
  const p = path.join(PUBLIC_DIR, '404.html');
  fs.readFile(p, (err, data) => {
    securityHeaders(res);
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(err ? '<h1>404 — Page not found</h1><p><a href="/">Go home</a></p>' : injectTokens(data.toString('utf8')));
  });
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 16384) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      const type = String(req.headers['content-type'] || '');
      try {
        if (type.includes('application/x-www-form-urlencoded')) {
          resolve({ form: true, data: Object.fromEntries(new URLSearchParams(text)) });
        } else {
          resolve({ form: false, data: JSON.parse(text || '{}') });
        }
      } catch { reject(new Error('bad body')); }
    });
    req.on('error', reject);
  });
}

let activeDownloads = 0;
function ytDlpBaseArgs() {
  const args = ['--no-playlist', '--no-warnings', '--socket-timeout', '30', '--retries', '3'];
  if (JS_RUNTIME && JS_RUNTIME !== 'none') args.push('--js-runtimes', JS_RUNTIME);
  return args;
}
function runYtDlp(args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(YTDLP, args, { shell: false });
    let stdout = '', stderr = '', settled = false;
    const done = (result) => { if (!settled) { settled = true; clearTimeout(timer); resolve(result); } };
    const timer = setTimeout(() => { child.kill('SIGKILL'); done({ ok: false, timeout: true, stderr }); }, timeoutMs);
    child.stdout.on('data', d => { stdout += d; if (stdout.length > 5_000_000) child.kill('SIGKILL'); });
    child.stderr.on('data', d => { stderr += d; if (stderr.length > 200000) stderr = stderr.slice(-200000); });
    child.on('error', () => done({ ok: false, spawnError: true, stderr }));
    child.on('close', code => done({ ok: code === 0, code, stdout, stderr }));
  });
}
const FORMAT_ID_RE = /^[A-Za-z0-9._+\/-]{1,64}$/;

// yt-dlp returns dozens of near-duplicate formats. Offer a short, sensible
// list: one entry per height, preferring MP4 with sound, highest first.
function curateFormats(formats) {
  const usable = (formats || []).filter(f => f.format_id && f.vcodec && f.vcodec !== 'none'
    && !/watermark/i.test(String(f.format_note || '')) && String(f.format_id) !== 'download');
  const byKey = new Map();
  for (const f of usable) {
    const height = f.height || 0;
    const key = height + '|' + (f.fps && f.fps > 30 ? '60' : '30');
    const score = (f.acodec && f.acodec !== 'none' ? 4 : 0) + (f.ext === 'mp4' ? 2 : 0) + (f.filesize || f.filesize_approx ? 1 : 0);
    const existing = byKey.get(key);
    if (!existing || score > existing._score) byKey.set(key, { ...f, _score: score });
  }
  return [...byKey.values()]
    .sort((a, b) => (b.height || 0) - (a.height || 0))
    .slice(0, 12)
    .map(f => ({
      format_id: String(f.format_id), ext: f.ext || '', height: f.height || null,
      width: f.width || null, fps: f.fps || null,
      filesize: f.filesize || f.filesize_approx || null,
      hasVideo: true, hasAudio: !!(f.acodec && f.acodec !== 'none'), vcodec: f.vcodec || '',
      note: f.format_note || ''
    }));
}

async function handleInfo(req, res) {
  if (!rateLimit('info:' + clientIp(req), 20, 60000)) return sendJson(res, 429, { error: 'Too many requests. Please wait a minute.' });
  let body; try { body = (await readBody(req)).data; } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
  const v = validateUrl(body.url);
  if (v.error) return sendJson(res, 400, { error: v.error });
  const r = await runYtDlp([...ytDlpBaseArgs(), '--dump-json', '--', v.url], INFO_TIMEOUT_MS);
  if (!r.ok) {
    const c = r.timeout
      ? { category: 'timeout', message: 'That took too long to read. Long videos can be slow — please try again.' }
      : r.spawnError
        ? { category: 'extractor-missing', message: 'Our downloader engine is unavailable right now. Please try again later.' }
        : classifyError(r.stderr, v.host);
    console.log('info host=' + v.host + ' result=error category=' + c.category);
    return sendJson(res, 502, { error: c.message, category: c.category });
  }
  let info; try { info = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return sendJson(res, 502, { error: 'Could not read that link.' }); }
  console.log('info host=' + v.host + ' result=ok');
  sendJson(res, 200, { title: info.title || 'Untitled', duration: info.duration || null,
    thumbnail: info.thumbnail || null, uploader: info.uploader || info.channel || null,
    platform: platformName(v.host), formats: curateFormats(info.formats) });
}

async function handleDownload(req, res) {
  let parsed; try { parsed = await readBody(req); } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
  const body = parsed.data;
  const fail = (status, message) => parsed.form ? sendHtmlError(res, status, message) : sendJson(res, status, { error: message });
  if (!rateLimit('dl:' + clientIp(req), 10, 60000)) return fail(429, 'Too many downloads. Please wait a minute.');
  const v = validateUrl(body.url);
  if (v.error) return fail(400, v.error);
  const audioOnly = body.audioOnly === true || body.audioOnly === 'true' || body.audioOnly === 'on';
  let formatId = body.format_id ? String(body.format_id) : '';
  if (formatId && !FORMAT_ID_RE.test(formatId)) return fail(400, 'Invalid format selection.');
  if (activeDownloads >= MAX_CONCURRENT) return fail(503, 'Server is busy with other downloads. Please try again shortly.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dw-'));
  activeDownloads++;
  let cleaned = false;
  const cleanup = () => { if (cleaned) return; cleaned = true; activeDownloads--; fs.rm(dir, { recursive: true, force: true }, () => {}); };
  const outTemplate = path.join(dir, 'media.%(ext)s');
  const args = [...ytDlpBaseArgs(), '--max-filesize', String(MAX_BYTES),
    '--restrict-filenames', '--no-mtime', '--merge-output-format', 'mp4', '-o', outTemplate];
  if (audioOnly) args.push('-x', '--audio-format', 'mp3');
  else if (formatId) args.push('-f', formatId + '+bestaudio[ext=m4a][abr<=128]/' + formatId + '+bestaudio[abr<=128]/' + formatId + '+bestaudio/' + formatId + '/best[height<=720]/best');
  else args.push('-S', 'res:720,vcodec:h264,ext:mp4', '-f', 'bestvideo*+bestaudio[abr<=128]/best');
  args.push('--', v.url);
  const r = await runYtDlp(args, DOWNLOAD_TIMEOUT_MS);
  if (!r.ok) {
    cleanup();
    const c = r.timeout
      ? { category: 'timeout', message: 'The download timed out. Try a lower quality or a shorter video.' }
      : r.spawnError
        ? { category: 'extractor-missing', message: 'Our downloader engine is unavailable right now. Please try again later.' }
        : classifyError(r.stderr, v.host);
    console.log('download host=' + v.host + ' audio=' + audioOnly + ' result=error category=' + c.category);
    return fail(502, c.message);
  }
  const files = fs.readdirSync(dir)
    .filter(f => !f.endsWith('.part') && !f.endsWith('.ytdl'))
    .map(f => ({ name: f, size: fs.statSync(path.join(dir, f)).size }))
    .sort((a, b) => b.size - a.size);
  if (!files.length || files[0].size === 0) { cleanup(); return fail(502, 'Download failed. No file was produced.'); }
  const file = path.join(dir, files[0].name);
  const ext = path.extname(file).toLowerCase() || (audioOnly ? '.mp3' : '.mp4');
  const types = {'.mp4':'video/mp4','.webm':'video/webm','.mkv':'video/x-matroska','.mp3':'audio/mpeg','.m4a':'audio/mp4','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'};
  console.log('download host=' + v.host + ' audio=' + audioOnly + ' result=ok bytes=' + files[0].size);
  securityHeaders(res);
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream',
    'Content-Disposition': 'attachment; filename="downloader-world-' + platformName(v.host).toLowerCase() + ext + '"',
    'Content-Length': files[0].size, 'Cache-Control': 'no-store' });
  const stream = fs.createReadStream(file);
  stream.on('error', () => { cleanup(); res.destroy(); });
  stream.on('close', cleanup);
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

async function handleContact(req, res) {
  if (!rateLimit('contact:' + clientIp(req), 5, 600000)) return sendJson(res, 429, { error: 'Too many messages. Please wait.' });
  let body; try { body = (await readBody(req)).data; } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
  const name = String(body.name || '').trim(), email = String(body.email || '').trim(), message = String(body.message || '').trim();
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || message.length < 10) {
    return sendJson(res, 400, { error: 'Please add your name, a valid email, and a message of at least 10 characters.' });
  }
  if (!CONTACT_EMAIL) return sendJson(res, 501, { error: 'The contact form is not set up yet, so your message was not sent. Please check back soon.' });
  console.log('contact message received (transport not configured)');
  return sendJson(res, 501, { error: 'Message delivery is not configured yet, so your message was not sent. Please email us directly at ' + CONTACT_EMAIL + '.' });
}

// Cached extractor check so /api/health can prove yt-dlp/ffmpeg are runnable
// in the deployed image without slowing the health check down.
let extractorStatus = { ytDlp: null, ffmpeg: null, checkedAt: 0 };
function refreshExtractorStatus() {
  if (Date.now() - extractorStatus.checkedAt < 300000) return;
  extractorStatus.checkedAt = Date.now();
  const probe = (cmd, args, key, parse) => {
    try {
      const child = spawn(cmd, args, { shell: false });
      let out = '';
      child.stdout.on('data', d => { out += d; });
      child.on('error', () => { extractorStatus[key] = null; });
      child.on('close', code => { extractorStatus[key] = code === 0 ? parse(out) : null; });
    } catch { extractorStatus[key] = null; }
  };
  probe(YTDLP, ['--version'], 'ytDlp', out => out.trim().split('\n')[0]);
  probe('ffmpeg', ['-version'], 'ffmpeg', out => /ffmpeg version (\S+)/.test(out) ? RegExp.$1 : true);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(u.pathname);
    if (req.method === 'GET' && pathname === '/api/health') {
      refreshExtractorStatus();
      return sendJson(res, 200, { ok: true, service: SITE_NAME, ytDlp: extractorStatus.ytDlp, ffmpeg: extractorStatus.ffmpeg });
    }
    if (req.method === 'POST' && pathname === '/api/info') return handleInfo(req, res);
    if (req.method === 'POST' && pathname === '/api/download') return handleDownload(req, res);
    if (req.method === 'POST' && pathname === '/api/contact') return handleContact(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed.' });
    if (LEGACY[pathname]) { securityHeaders(res); res.writeHead(301, { Location: LEGACY[pathname] }); return res.end(); }
    if (PAGES[pathname]) return serveFile(res, path.join(PUBLIC_DIR, PAGES[pathname]));
    const resolved = path.resolve(PUBLIC_DIR, '.' + pathname);
    if (!resolved.startsWith(PUBLIC_DIR + path.sep)) return serve404(res);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return serveFile(res, resolved);
    return serve404(res);
  } catch (e) {
    console.error('request error', e && e.message);
    if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong.' });
  }
});

if (require.main === module) {
  refreshExtractorStatus();
  server.listen(PORT, '0.0.0.0', () => console.log(SITE_NAME + ' listening on ' + PORT));
}
module.exports = { server, validateUrl, hostAllowed, rateLimit, injectTokens, extractUrl, normalizeUrl, classifyError, curateFormats, PAGES };
