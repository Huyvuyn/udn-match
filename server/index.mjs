import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IS_PRODUCTION,
  ENABLE_DEMO_PROFILES,
  getDb,
  getDbDriver
} from './db.mjs';
import { getActiveMailProvider } from './mailer.mjs';
import { getSecurityHeaders } from './security.mjs';
import { handleApi, sendJson } from './apiHandler.mjs';

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res, urlPath) {
  let cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  if (cleanPath === '/' || cleanPath === '') cleanPath = '/index.html';

  const hasDist = fs.existsSync(path.join(DIST_DIR, 'index.html'));
  const primaryRoot = hasDist ? DIST_DIR : PUBLIC_DIR;

  const tryResolve = (baseDir) => {
    const candidate = path.resolve(baseDir, `.${cleanPath}`);
    if (!candidate.startsWith(baseDir)) return { forbidden: true };
    if (fs.existsSync(candidate) && !fs.statSync(candidate).isDirectory()) {
      return { file: candidate };
    }
    return { file: null };
  };

  let hit = tryResolve(primaryRoot);
  if (hit.forbidden) {
    res.writeHead(403, getSecurityHeaders(false));
    res.end('Forbidden');
    return;
  }
  if (!hit.file && hasDist) {
    hit = tryResolve(PUBLIC_DIR);
    if (hit.forbidden) {
      res.writeHead(403, getSecurityHeaders(false));
      res.end('Forbidden');
      return;
    }
  }

  const targetFile = hit.file || path.join(primaryRoot, 'index.html');
  const ext = path.extname(targetFile).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const isHtml = ext === '.html';
  const cacheHeader =
    ext === '.jpg' || ext === '.png' || ext === '.webp' || ext === '.svg'
      ? 'public, max-age=86400'
      : isHtml
        ? 'no-cache'
        : 'public, max-age=31536000, immutable';

  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': cacheHeader,
    ...getSecurityHeaders(isHtml)
  });
  fs.createReadStream(targetFile).pipe(res);
}

// Initialize database on boot before accepting requests
await getDb();

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
    if (parsedUrl.pathname.startsWith('/api/')) {
      await handleApi(req, res, parsedUrl);
      return;
    }
    serveStatic(req, res, parsedUrl.pathname);
  } catch (err) {
    console.error('[UDN Match Error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Lỗi máy chủ nội bộ.' });
    }
  }
});

server.listen(PORT, HOST, () => {
  const displayHost = HOST === '0.0.0.0' ? '127.0.0.1' : HOST;
  console.log(
    `UDN Match server đang chạy tại http://${displayHost}:${PORT} (host=${HOST}, mode=${
      IS_PRODUCTION ? 'production' : 'development'
    }, db=${getDbDriver()}, mailer=${getActiveMailProvider()}, demoProfiles=${ENABLE_DEMO_PROFILES})`
  );
});
