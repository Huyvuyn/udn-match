import {
  IS_VERCEL,
  IS_PRODUCTION,
  ENABLE_DEMO_PROFILES,
  getDb,
  getDbDriver,
  validateUdnStudentEmail,
  getUserByEmail,
  getAccountSavedStats,
  createOtpChallengeRecord,
  verifyOtpChallengeAndCreateSession,
  getUserBySessionToken,
  revokeSessionToken,
  deleteUserAccountPermanently,
  getUploadById,
  getPublicCoverPhotos,
  isPublicCoverUpload,
  updateUserProfile,
  recordSwipe,
  rewindLastPass,
  resetSkippedSwipes,
  getMatchMessagesForUser,
  createChatMessage,
  createDemoSeedReplyIfApplicable,
  deleteMatchForUser,
  createHangoutRecord,
  toggleJoinHangoutRecord,
  deleteHangoutRecord,
  blockAndReportUser,
  getPublicAuthSummary,
  getBootstrapPayload,
  touchUserActivity
} from './db.mjs';
import { deliverOtpEmail, getActiveMailProvider } from './mailer.mjs';
import {
  checkRateLimit,
  getClientIp,
  getSecurityHeaders,
  isSecureRequest
} from './security.mjs';

const SESSION_COOKIE = 'udn_session';
const SERVER_START_MS = Date.now();

/* ============================================================================
   REAL-TIME SSE HUB (Used on persistent Node servers; Vercel uses smart polling)
   ============================================================================ */
const sseClients = new Map(); // userId -> Set<http.ServerResponse>

function addSseClient(userId, res) {
  let set = sseClients.get(userId);
  if (!set) {
    set = new Set();
    sseClients.set(userId, set);
  }
  set.add(res);
}

function removeSseClient(userId, res) {
  const set = sseClients.get(userId);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) sseClients.delete(userId);
}

function pushToUser(userId, eventName, payload) {
  if (IS_VERCEL) return;
  const set = sseClients.get(userId);
  if (!set || set.size === 0) return;
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const clientRes of set) {
    try {
      clientRes.write(frame);
    } catch {
      removeSseClient(userId, clientRes);
    }
  }
}

if (!IS_VERCEL) {
  setInterval(() => {
    for (const [userId, set] of sseClients.entries()) {
      for (const clientRes of set) {
        try {
          clientRes.write(': ping\n\n');
        } catch {
          removeSseClient(userId, clientRes);
        }
      }
    }
  }, 25000).unref();
}

/* ============================================================================
   HTTP HELPERS (Compatible with both Node http.IncomingMessage & Vercel req)
   ============================================================================ */
function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const map = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        map[k] = decodeURIComponent(v);
      } catch {
        map[k] = v;
      }
    }
  }
  return map;
}

function buildSessionCookie(req, token, maxAgeSec = 60 * 60 * 24 * 7) {
  const secureFlag = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secureFlag}`;
}

function clearSessionCookie(req) {
  const secureFlag = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`;
}

export function sendJson(res, status, data, extraHeaders = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...getSecurityHeaders(false),
    ...extraHeaders
  });
  res.end(payload);
}

function readJsonBody(req, maxBytes = 4.2 * 1024 * 1024) {
  // Handle Vercel/framework pre-parsed req.body safely without hanging on stream
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (!req.body.trim()) return Promise.resolve({});
      try {
        return Promise.resolve(JSON.parse(req.body));
      } catch {
        return Promise.reject(new Error('Định dạng JSON không hợp lệ.'));
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length === 0) return Promise.resolve({});
      try {
        return Promise.resolve(JSON.parse(req.body.toString('utf8')));
      } catch {
        return Promise.reject(new Error('Định dạng JSON không hợp lệ.'));
      }
    }
    if (typeof req.body === 'object' && req.body !== null) {
      return Promise.resolve(req.body);
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Dữ liệu gửi lên quá lớn (tối đa 4MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Định dạng JSON không hợp lệ.'));
      }
    });
    req.on('error', reject);
  });
}

/* ============================================================================
   UNIFIED API ROUTER (Vercel Serverless + Local Node HTTP Server)
   ============================================================================ */
export async function handleApi(req, res, parsedUrl) {
  const pathname = parsedUrl.pathname;
  const method = (req.method || 'GET').toUpperCase();
  const ip = getClientIp(req);
  const cookies = parseCookies(req);
  const sessionToken = cookies[SESSION_COOKIE] || '';
  const realtimeMode = IS_VERCEL ? 'poll' : 'sse';

  // 0. Healthcheck endpoint
  if (method === 'GET' && pathname === '/api/health') {
    const db = await getDb();
    await db.get('SELECT 1 AS ok');
    return sendJson(res, 200, {
      ok: true,
      mode: IS_PRODUCTION ? 'production' : 'development',
      runtime: IS_VERCEL ? 'vercel-serverless' : 'node-server',
      realtime: realtimeMode,
      db: getDbDriver(),
      mailer: getActiveMailProvider(),
      demoProfiles: ENABLE_DEMO_PROFILES,
      uptimeSec: Math.round((Date.now() - SERVER_START_MS) / 1000)
    });
  }

  /* --------------------------------------------------------------------------
     PUBLIC AUTH ENDPOINTS (Strictly enforce official ĐHĐN university emails)
     -------------------------------------------------------------------------- */

  // A1. Check current session & public school metadata + real users' opt-in cover photos
  if (method === 'GET' && pathname === '/api/auth/me') {
    const [user, pub, coverPhotos] = await Promise.all([
      getUserBySessionToken(sessionToken),
      getPublicAuthSummary(),
      getPublicCoverPhotos(12)
    ]);

    if (!user) {
      const headers = sessionToken ? { 'Set-Cookie': clearSessionCookie(req) } : {};
      return sendJson(
        res,
        200,
        {
          authenticated: false,
          user: null,
          schools: pub.schools,
          stats: pub.stats,
          coverPhotos,
          realtime: realtimeMode,
          mailer: getActiveMailProvider(),
          isProduction: IS_PRODUCTION
        },
        headers
      );
    }

    await touchUserActivity(user.id);
    return sendJson(res, 200, {
      authenticated: true,
      user,
      schools: pub.schools,
      stats: pub.stats,
      coverPhotos,
      realtime: realtimeMode,
      mailer: getActiveMailProvider(),
      isProduction: IS_PRODUCTION
    });
  }

  // A1b. Serve DB-stored student avatar images
  const uploadHit = pathname.match(/^\/api\/uploads\/([a-zA-Z0-9_-]+)$/);
  if (uploadHit && method === 'GET') {
    const uploadId = uploadHit[1];
    const loggedInUser = await getUserBySessionToken(sessionToken);
    if (!loggedInUser && !(await isPublicCoverUpload(uploadId))) {
      return sendJson(res, 401, {
        error: 'Vui lòng đăng nhập bằng email sinh viên ĐH Đà Nẵng để xem ảnh này.',
        requireAuth: true
      });
    }
    const upload = await getUploadById(uploadId);
    if (!upload) {
      res.writeHead(404, getSecurityHeaders(false));
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': upload.mime_type,
      'Cache-Control': loggedInUser ? 'private, max-age=86400' : 'public, max-age=300',
      ...getSecurityHeaders(false)
    });
    res.end(Buffer.from(upload.data));
    return;
  }

  // A2. Request 6-digit OTP to an official ĐHĐN student email (Rate-limited!)
  if (method === 'POST' && pathname === '/api/auth/request-otp') {
    const ipLimit = checkRateLimit('otp_ip', ip, IS_PRODUCTION ? 8 : 30, 1000 * 60 * 10);
    if (!ipLimit.allowed) {
      return sendJson(
        res,
        429,
        { error: `Bạn yêu cầu mã OTP quá nhanh. Vui lòng thử lại sau ${ipLimit.retryAfterSec} giây.` },
        { 'Retry-After': String(ipLimit.retryAfterSec) }
      );
    }

    const body = await readJsonBody(req);
    const check = validateUdnStudentEmail(body.email);
    if (!check.valid) {
      return sendJson(res, 400, { error: check.error });
    }

    const emailLimit = checkRateLimit(
      'otp_email',
      check.email,
      IS_PRODUCTION ? 4 : 20,
      1000 * 60 * 10
    );
    if (!emailLimit.allowed) {
      return sendJson(
        res,
        429,
        { error: `Email này vừa yêu cầu quá nhiều mã OTP. Vui lòng chờ ${emailLimit.retryAfterSec} giây.` },
        { 'Retry-After': String(emailLimit.retryAfterSec) }
      );
    }

    const { code, expiresInSec } = await createOtpChallengeRecord(check.email);

    let delivery;
    try {
      delivery = await deliverOtpEmail({
        email: check.email,
        school: check.school,
        code
      });
    } catch (err) {
      return sendJson(res, err.statusCode || 502, {
        error: err.message || 'Không thể gửi email mã xác thực OTP.'
      });
    }

    const existingUser = await getUserByEmail(check.email);
    return sendJson(res, 200, {
      ok: true,
      email: check.email,
      school: check.school,
      isExistingAccount: Boolean(existingUser),
      savedStats: existingUser ? await getAccountSavedStats(existingUser.id) : undefined,
      expiresInSec,
      deliveryMode: delivery.deliveryMode,
      ...(delivery.devOtp ? { devOtp: delivery.devOtp } : {})
    });
  }

  // A3. Verify 6-digit OTP & establish HttpOnly (Secure on HTTPS) session cookie
  if (method === 'POST' && pathname === '/api/auth/verify-otp') {
    const ipLimit = checkRateLimit('verify_ip', ip, IS_PRODUCTION ? 15 : 50, 1000 * 60 * 10);
    if (!ipLimit.allowed) {
      return sendJson(
        res,
        429,
        { error: `Bạn thử xác thực quá nhiều lần. Vui lòng chờ ${ipLimit.retryAfterSec} giây.` },
        { 'Retry-After': String(ipLimit.retryAfterSec) }
      );
    }

    const body = await readJsonBody(req);
    const result = await verifyOtpChallengeAndCreateSession(body.email, body.code, {
      name: body.name,
      age: body.age,
      gender: body.gender,
      major: body.major,
      cohort: body.cohort,
      intent: body.intent,
      avatar: body.avatar
    });

    if (!result.ok) {
      return sendJson(res, 400, { error: result.error });
    }

    return sendJson(
      res,
      200,
      {
        ok: true,
        isNewAccount: result.isNewAccount,
        user: result.user,
        state: await getBootstrapPayload(result.user.id)
      },
      { 'Set-Cookie': buildSessionCookie(req, result.token) }
    );
  }

  // A4. Logout & destroy session
  if (method === 'POST' && pathname === '/api/auth/logout') {
    await revokeSessionToken(sessionToken);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie(req) });
  }

  /* --------------------------------------------------------------------------
     PROTECTED STUDENT-ONLY API GATE (401 Unauthorized without verified session)
     -------------------------------------------------------------------------- */
  const authUser = await getUserBySessionToken(sessionToken);
  if (!authUser) {
    const headers = sessionToken ? { 'Set-Cookie': clearSessionCookie(req) } : {};
    return sendJson(
      res,
      401,
      {
        error: 'Vui lòng đăng nhập bằng email sinh viên ĐH Đà Nẵng để sử dụng UDN Match.',
        requireAuth: true
      },
      headers
    );
  }

  if (method !== 'GET') {
    const writeLimit = checkRateLimit('api_write', authUser.id, 120, 1000 * 60);
    if (!writeLimit.allowed) {
      return sendJson(
        res,
        429,
        { error: 'Thao tác quá nhanh, vui lòng chậm lại vài giây.' },
        { 'Retry-After': String(writeLimit.retryAfterSec) }
      );
    }
  }

  // P1. Real-Time SSE stream (Persistent Node server) / graceful close on Vercel Serverless
  if (method === 'GET' && pathname === '/api/events') {
    if (IS_VERCEL) {
      return sendJson(res, 200, { ok: true, realtime: 'poll' });
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...getSecurityHeaders(false)
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ userId: authUser.id, ts: Date.now() })}\n\n`);
    addSseClient(authUser.id, res);
    await touchUserActivity(authUser.id);

    req.on('close', () => {
      removeSseClient(authUser.id, res);
    });
    return;
  }

  // 1. Bootstrap full state with filters
  if (method === 'GET' && pathname === '/api/bootstrap') {
    await touchUserActivity(authUser.id);
    const filters = {
      intent: parsedUrl.searchParams.get('intent') || 'all',
      school: parsedUrl.searchParams.get('school') || 'ALL',
      gender: parsedUrl.searchParams.get('gender') || '',
      area: parsedUrl.searchParams.get('area') || 'ALL',
      q: parsedUrl.searchParams.get('q') || ''
    };
    return sendJson(res, 200, await getBootstrapPayload(authUser.id, filters));
  }

  // 2. Update current student profile
  if ((method === 'PUT' || method === 'POST') && pathname === '/api/profile/me') {
    const body = await readJsonBody(req);
    await updateUserProfile(authUser.id, body);
    return sendJson(res, 200, { ok: true, state: await getBootstrapPayload(authUser.id) });
  }

  // 2b. Permanently delete student account & all associated data
  if (method === 'DELETE' && pathname === '/api/account/me') {
    await deleteUserAccountPermanently(authUser.id);
    const clients = sseClients.get(authUser.id);
    if (clients) {
      for (const c of clients) {
        try {
          c.end();
        } catch {
          // ignore
        }
      }
      sseClients.delete(authUser.id);
    }
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie(req) });
  }

  // 3. Swipe action (like, pass, superlike)
  if (method === 'POST' && pathname === '/api/swipe') {
    const body = await readJsonBody(req);
    const { targetId, action, note } = body;
    if (!targetId || !['like', 'pass', 'superlike'].includes(action)) {
      return sendJson(res, 400, { error: 'Hành động không hợp lệ.' });
    }

    const resSwipe = await recordSwipe(authUser.id, targetId, action, note);
    if (resSwipe.error) {
      return sendJson(res, resSwipe.status || 400, { error: resSwipe.error });
    }

    for (const partnerId of resSwipe.notifyPartnerIds || []) {
      if (resSwipe.matched && resSwipe.match) {
        pushToUser(partnerId, 'match_created', {
          matchId: resSwipe.match.id,
          partnerName: authUser.name,
          partnerSchool: authUser.schoolCode
        });
      } else {
        pushToUser(partnerId, 'likes_updated', {
          fromSchool: authUser.schoolCode
        });
      }
    }

    return sendJson(res, 200, {
      ok: true,
      matched: resSwipe.matched,
      match: resSwipe.match,
      state: await getBootstrapPayload(authUser.id)
    });
  }

  // 4. Rewind last pass swipe
  if (method === 'POST' && pathname === '/api/swipe/rewind') {
    const resRewind = await rewindLastPass(authUser.id);
    if (resRewind.error) {
      return sendJson(res, resRewind.status || 400, { error: resRewind.error });
    }
    return sendJson(res, 200, {
      ok: true,
      restoredId: resRewind.restoredId,
      state: await getBootstrapPayload(authUser.id)
    });
  }

  // 5. Reset skipped profiles
  if (method === 'POST' && pathname === '/api/swipe/reset') {
    await resetSkippedSwipes(authUser.id);
    return sendJson(res, 200, { ok: true, state: await getBootstrapPayload(authUser.id) });
  }

  // 6. Get messages for a match
  const matchMsgHit = pathname.match(/^\/api\/matches\/([^/]+)\/messages$/);
  if (matchMsgHit && method === 'GET') {
    const payload = await getMatchMessagesForUser(authUser.id, matchMsgHit[1]);
    if (!payload) return sendJson(res, 404, { error: 'Không tìm thấy cuộc trò chuyện.' });
    return sendJson(res, 200, payload);
  }

  // 7. Send message (text or date_invite)
  if (matchMsgHit && method === 'POST') {
    const matchId = matchMsgHit[1];
    const body = await readJsonBody(req);
    const resMsg = await createChatMessage(authUser.id, matchId, body);
    if (resMsg.error) {
      return sendJson(res, resMsg.status || 400, { error: resMsg.error });
    }

    if (!resMsg.partnerIsSeed && resMsg.partnerId) {
      pushToUser(resMsg.partnerId, 'message_new', {
        matchId,
        message: resMsg.message,
        senderName: authUser.name
      });
    }

    return sendJson(res, 201, {
      ok: true,
      message: resMsg.message,
      partnerIsSeed: resMsg.partnerIsSeed
    });
  }

  // 7b. Typing indicator
  const typingHit = pathname.match(/^\/api\/matches\/([^/]+)\/typing$/);
  if (typingHit && method === 'POST') {
    if (!IS_VERCEL) {
      const matchId = typingHit[1];
      const detail = await getMatchMessagesForUser(authUser.id, matchId);
      if (detail && detail.partnerIsReal && detail.partnerId) {
        pushToUser(detail.partnerId, 'typing', {
          matchId,
          userId: authUser.id,
          name: authUser.name
        });
      }
    }
    return sendJson(res, 200, { ok: true });
  }

  // 8. Demo seed contextual reply
  const replyHit = pathname.match(/^\/api\/matches\/([^/]+)\/reply$/);
  if (replyHit && method === 'POST') {
    const resRep = await createDemoSeedReplyIfApplicable(authUser.id, replyHit[1]);
    if (resRep.error) {
      return sendJson(res, resRep.status || 400, { error: resRep.error });
    }
    return sendJson(res, 201, resRep);
  }

  // 9. Unmatch
  const matchSingleHit = pathname.match(/^\/api\/matches\/([^/]+)$/);
  if (matchSingleHit && method === 'DELETE') {
    const removed = await deleteMatchForUser(authUser.id, matchSingleHit[1]);
    if (!removed) return sendJson(res, 404, { error: 'Không tìm thấy tương hợp.' });
    if (removed.partnerId) {
      pushToUser(removed.partnerId, 'state_refresh', { reason: 'unmatch' });
    }
    return sendJson(res, 200, { ok: true, state: await getBootstrapPayload(authUser.id) });
  }

  // 10. Create campus hangout
  if (method === 'POST' && pathname === '/api/hangouts') {
    const body = await readJsonBody(req);
    const created = await createHangoutRecord(authUser, body);
    if (created.error) {
      return sendJson(res, created.status || 400, { error: created.error });
    }
    return sendJson(res, 201, { ok: true, id: created.id, state: await getBootstrapPayload(authUser.id) });
  }

  // 11. Toggle join hangout
  const hangoutJoinHit = pathname.match(/^\/api\/hangouts\/([^/]+)\/toggle-join$/);
  if (hangoutJoinHit && method === 'POST') {
    const resJoin = await toggleJoinHangoutRecord(authUser.id, hangoutJoinHit[1]);
    if (resJoin.error) {
      return sendJson(res, resJoin.status || 400, { error: resJoin.error });
    }
    return sendJson(res, 200, {
      ok: true,
      joined: resJoin.joined,
      state: await getBootstrapPayload(authUser.id)
    });
  }

  // 11b. Delete hangout
  const hangoutSingleHit = pathname.match(/^\/api\/hangouts\/([^/]+)$/);
  if (hangoutSingleHit && method === 'DELETE') {
    const resDel = await deleteHangoutRecord(authUser.id, hangoutSingleHit[1]);
    if (resDel.error) {
      return sendJson(res, resDel.status || 400, { error: resDel.error });
    }
    return sendJson(res, 200, { ok: true, state: await getBootstrapPayload(authUser.id) });
  }

  // 12. Bidirectional Block & Report user
  if (method === 'POST' && pathname === '/api/report') {
    const body = await readJsonBody(req);
    const { targetId, reason } = body;
    if (!targetId) return sendJson(res, 400, { error: 'Thiếu mã hồ sơ.' });
    const resRep = await blockAndReportUser(authUser.id, targetId, reason);
    if (resRep.error) {
      return sendJson(res, resRep.status || 400, { error: resRep.error });
    }
    pushToUser(targetId, 'state_refresh', { reason: 'block' });
    return sendJson(res, 200, { ok: true, state: await getBootstrapPayload(authUser.id) });
  }

  return sendJson(res, 404, { error: 'API endpoint không tồn tại.' });
}
