const TRUST_PROXY =
  process.env.TRUST_PROXY === 'true' ||
  process.env.NODE_ENV === 'production' ||
  Boolean(process.env.VERCEL);

const buckets = new Map();

export function getClientIp(req) {
  if (TRUST_PROXY) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function isSecureRequest(req) {
  if (req.socket?.encrypted) return true;
  if (TRUST_PROXY) {
    const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
    if (proto.split(',')[0].trim() === 'https') return true;
  }
  return false;
}

/**
 * In-memory sliding-window rate limiter.
 * Returns { allowed: true } or { allowed: false, retryAfterSec }.
 */
export function checkRateLimit(bucketName, key, maxHits, windowMs) {
  const now = Date.now();
  const fullKey = `${bucketName}:${key}`;
  const cutoff = now - windowMs;
  const list = (buckets.get(fullKey) || []).filter((ts) => ts > cutoff);

  if (list.length >= maxHits) {
    const oldest = list[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(fullKey, list);
    return { allowed: false, retryAfterSec };
  }

  list.push(now);
  buckets.set(fullKey, list);

  // Opportunistic pruning so memory stays bounded
  if (buckets.size > 4000) {
    for (const [k, hits] of buckets.entries()) {
      const alive = hits.filter((ts) => ts > now - 1000 * 60 * 15);
      if (alive.length === 0) buckets.delete(k);
      else buckets.set(k, alive);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function getSecurityHeaders(isHtml = false) {
  const base = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  };

  if (isHtml) {
    base['Content-Security-Policy'] = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join('; ');
  }

  return base;
}
