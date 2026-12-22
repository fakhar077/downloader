'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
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

const DEFAULT_ALLOWED = [
  'instagram.com','facebook.com','fb.watch','tiktok.com','pinterest.com','pin.it',
  'x.com','twitter.com','reddit.com','redd.it','youtube.com','youtu.be'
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
    if (d.includes('*')) { // e.g. pinterest.*  -> match pinterest.<tld> and subdomains
      const [pre] = d.split('.*');
      return host.startsWith(pre + '.') || host.includes('.' + pre + '.');
    }
    return host === d || host.endsWith('.' + d);
  });
}
// pinterest country domains
function validateUrl(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch { return { error: 'Please enter a valid URL.' }; }
  if (!['http:', 'https:'].includes(u.protocol)) return { error: 'Only http(s) URLs are supported.' };
  if (u.username || u.password) return { error: 'URLs with embedded credentials are not supported.' };
  const host = u.hostname.toLowerCase();
  const pinterest = /(^|\.)pinterest\.[a-z.]+$/.test(host);
  if (!pinterest && !hostAllowed(host)) {
    return { error: 'This site is not supported. Paste a public link from Instagram, Facebook, TikTok, Pinterest, X, Reddit or YouTube.' };
  }
  return { url: u.toString(), host };
}

function clientIp(req) {
  // Behind Render's proxy the first x-forwarded-for hop is the client.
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
  const body = JSON.stringify(obj);
  securityHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function injectTokens(html) {
  let out = html
    .replaceAll('__SITE_NAME__', SITE_NAME)
    .replaceAll('__SITE_URL__', SITE_URL)
    .replaceAll('__CONTACT_EMAIL__', CONTACT_EMAIL || 'TODO: set CONTACT_EMAIL');
  // Analytics / ads only when configured; otherwise strip token blocks.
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
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 16384) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}

let activeDownloads = 0;
function runYtDlp(args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(YTDLP, args, { shell: false });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ ok: false, timeout: true }); }, timeoutMs);
    child.stdout.on('data', d => { stdout += d; if (stdout.length > 5_000_000) child.kill('SIGKILL'); });
    child.stderr.on('data', d => { stderr += d; if (stderr.length > 200000) stderr = stderr.slice(-200000); });
    child.on('error', () => { clearTimeout(timer); resolve({ ok: false, spawnError: true }); });
    child.on('close', code => { clearTimeout(timer); resolve({ ok: code === 0, code, stdout, stderr }); });
  });
}
const FORMAT_ID_RE = /^[A-Za-z0-9._+\/-]{1,64}$/;

async function handleInfo(req, res) {
  if (!rateLimit('info:' + clientIp(req), 20, 60000)) return sendJson(res, 429, { error: 'Too many requests. Please wait a minute.' });
  let body; try { body = await readJson(req); } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
  const v = validateUrl(body.url);
  if (v.error) return sendJson(res, 400, { error: v.error });
  console.log('info host=' + v.host);
  const r = await runYtDlp(['--no-playlist','--dump-json','--no-warnings','--', v.url], 30000);
  if (!r.ok) return sendJson(res, 502, { error: r.timeout ? 'That took too long. Try again.' : 'Could not read that link. It may be private, deleted, or unsupported.' });
  let info; try { info = JSON.parse(r.stdout); } catch { return sendJson(res, 502, { error: 'Could not read that link.' }); }
  const formats = (info.formats || [])
    .filter(f => f.format_id && (f.vcodec !== 'none' || f.acodec !== 'none'))
    .map(f => ({ format_id: String(f.format_id), ext: f.ext || '', height: f.height || null,
      width: f.width || null, fps: f.fps || null, filesize: f.filesize || f.filesize_approx || null,
      hasVideo: f.vcodec !== 'none', hasAudio: f.acodec !== 'none', note: f.format_note || '' }))
    .slice(0, 60);
  sendJson(res, 200, { title: info.title || 'Untitled', duration: info.duration || null,
    thumbnail: info.thumbnail || null, uploader: info.uploader || null, formats });
}

async function handleDownload(req, res) {
  if (!rateLimit('dl:' + clientIp(req), 10, 60000)) return sendJson(res, 429, { error: 'Too many downloads. Please wait a minute.' });
  let body; try { body = await readJson(req); } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
  const v = validateUrl(body.url);
  if (v.error) return sendJson(res, 400, { error: v.error });
  const audioOnly = body.audioOnly === true;
  let formatId = body.format_id ? String(body.format_id) : '';
  if (formatId && !FORMAT_ID_RE.test(formatId)) return sendJson(res, 400, { error: 'Invalid format selection.' });
  if (activeDownloads >= MAX_CONCURRENT) return sendJson(res, 503, { error: 'Server is busy. Please try again shortly.' });
  console.log('download host=' + v.host + ' audio=' + audioOnly);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dw-'));
  activeDownloads++;
  const cleanup = () => { activeDownloads--; fs.rm(dir, { recursive: true, force: true }, () => {}); };
  const outTemplate = path.join(dir, 'media.%(ext)s');
  const args = ['--no-playlist','--no-warnings','--max-filesize', String(MAX_BYTES),
    '--restrict-filenames','-o', outTemplate];
  if (audioOnly) args.push('-x','--audio-format','mp3');
  else if (formatId) args.push('-f', formatId + '+bestaudio/' + formatId + '/best');
  else args.push('-f', 'best[ext=mp4]/best');
  args.push('--', v.url);
  const r = await runYtDlp(args, 120000);
  if (!r.ok) { cleanup(); return sendJson(res, 502, { error: r.timeout ? 'Download timed out. Try a shorter video.' : 'Download failed. The link may be private, deleted, too large, or unsupported.' }); }
  const files = fs.readdirSync(dir).filter(f => !f.endsWith('.part'));
  if (!files.length) { cleanup(); return sendJson(res, 502, { error: 'Download failed. No file was produced.' }); }
  const file = path.join(dir, files[0]);
  const ext = path.extname(file).toLowerCase();
  const types = {'.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.m4a':'audio/mp4','.jpg':'image/jpeg','.png':'image/png'};
  securityHeaders(res);
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream',
    'Content-Disposition': 'attachment; filename="downloader-world' + ext + '"',
    'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store' });
  const stream = fs.createReadStream(file);
  stream.pipe(res);
  stream.on('close', cleanup);
  res.on('close', () => { stream.destroy(); });
}

async function handleContact(req, res) {
  if (!rateLimit('contact:' + clientIp(req), 5, 600000)) return sendJson(res, 429, { error: 'Too many messages. Please wait.' });
  let body; try { body = await readJson(req); } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
  const name = String(body.name || '').trim(), email = String(body.email || '').trim(), message = String(body.message || '').trim();
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || message.length < 10) {
    return sendJson(res, 400, { error: 'Please add your name, a valid email, and a message of at least 10 characters.' });
  }
  if (!CONTACT_EMAIL) return sendJson(res, 501, { error: 'Contact form is not configured yet. Please check back soon.' });
  // No mail transport configured in phase 1: do not fake success.
  console.log('contact message received (transport not configured)');
  return sendJson(res, 501, { error: 'Message delivery is not configured yet. Please email us directly at ' + CONTACT_EMAIL + '.' });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(u.pathname);
    if (req.method === 'GET' && pathname === '/api/health') return sendJson(res, 200, { ok: true, service: SITE_NAME });
    if (req.method === 'POST' && pathname === '/api/info') return handleInfo(req, res);
    if (req.method === 'POST' && pathname === '/api/download') return handleDownload(req, res);
    if (req.method === 'POST' && pathname === '/api/contact') return handleContact(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed.' });
    if (LEGACY[pathname]) { securityHeaders(res); res.writeHead(301, { Location: LEGACY[pathname] }); return res.end(); }
    if (PAGES[pathname]) return serveFile(res, path.join(PUBLIC_DIR, PAGES[pathname]));
    // static assets with traversal guard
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
  server.listen(PORT, '0.0.0.0', () => console.log(SITE_NAME + ' listening on ' + PORT));
}
module.exports = { server, validateUrl, hostAllowed, rateLimit, injectTokens, PAGES };
