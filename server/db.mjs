import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  UDN_SCHOOLS,
  CAMPUS_AREAS,
  INTEREST_OPTIONS,
  DANANG_DATE_SPOTS,
  DANANG_ICEBREAKERS,
  SEED_PROFILES,
  SEED_HANGOUTS
} from './udnData.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DEFAULT_DB_PATH = path.join(DATA_DIR, 'udnmatch.db');
const LEGACY_JSON_PATH = path.join(DATA_DIR, 'store.json');

export const IS_PRODUCTION = process.env.NODE_ENV === 'production';
export const ENABLE_DEMO_PROFILES =
  process.env.ENABLE_DEMO_PROFILES !== undefined
    ? process.env.ENABLE_DEMO_PROFILES.toLowerCase() === 'true'
    : !IS_PRODUCTION;

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const OTP_TTL_MS = 1000 * 60 * 5; // 5 minutes
const OTP_MAX_ATTEMPTS = 5;

let dbInstance = null;

export function getDbPath() {
  return process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : DEFAULT_DB_PATH;
}

export function getSchoolByCode(code) {
  return UDN_SCHOOLS.find((s) => s.code === code) || UDN_SCHOOLS[0];
}

export function validateUdnStudentEmail(rawEmail) {
  if (!rawEmail || typeof rawEmail !== 'string') {
    return { valid: false, error: 'Vui lòng nhập email sinh viên do trường thuộc ĐH Đà Nẵng cấp.' };
  }

  const normalized = rawEmail.trim().toLowerCase();
  const parts = normalized.split('@');
  if (parts.length !== 2) {
    return { valid: false, error: 'Địa chỉ email không đúng định dạng.' };
  }

  const [localPart, domain] = parts;
  if (!/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/.test(localPart) || localPart.includes('..')) {
    return { valid: false, error: 'Tên tài khoản email trước dấu @ không hợp lệ.' };
  }

  const matchedSchool = UDN_SCHOOLS.find((school) =>
    (school.acceptedDomains || [school.domain]).includes(domain)
  );

  if (!matchedSchool) {
    return {
      valid: false,
      error:
        'Chỉ chấp nhận email sinh viên chính thức do 8 trường thuộc Đại học Đà Nẵng cấp (VD: @sv1.dut.udn.vn, @sv.dut.udn.vn, @due.udn.vn, @vku.udn.vn, @ufl.udn.vn, @ued.udn.vn, @ute.udn.vn, @smp.udn.vn, @vnuk.udn.vn).'
    };
  }

  return {
    valid: true,
    email: normalized,
    localPart,
    domain,
    school: matchedSchool
  };
}

function hashSha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function guessNameFromEmail(localPart) {
  const cleaned = localPart
    .replace(/\d+/g, ' ')
    .replace(/[._+-]+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 2) return 'Sinh viên ĐHĐN';
  return cleaned
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function rowToUser(row) {
  if (!row) return null;
  const school = getSchoolByCode(row.school_code);
  return {
    id: row.id,
    name: row.name,
    age: row.age,
    gender: row.gender,
    lookingForGender: row.looking_for_gender || 'all',
    schoolCode: row.school_code,
    schoolName: school.name,
    schoolFullName: school.fullName,
    schoolColor: school.color,
    schoolBg: school.bg,
    major: row.major || '',
    cohort: row.cohort || '',
    area: row.area || school.area,
    intent: row.intent || 'both',
    verified: Boolean(row.verified),
    studentEmail: row.email,
    avatar: row.avatar || '/assets/avatars/me-default.svg',
    mbti: row.mbti || '',
    zodiac: row.zodiac || '',
    bio: row.bio || '',
    lookingFor: row.looking_for || '',
    interests: safeJsonParse(row.interests_json, []),
    prompts: safeJsonParse(row.prompts_json, []),
    onboardingCompleted: Boolean(row.onboarding_completed),
    showOnCover: row.show_on_cover === undefined ? true : Boolean(row.show_on_cover),
    isSeed: Boolean(row.is_seed),
    lastActiveAt: row.last_active_at || row.created_at
  };
}

export function getDb() {
  if (dbInstance) return dbInstance;
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      age INTEGER NOT NULL DEFAULT 20,
      gender TEXT NOT NULL DEFAULT 'male',
      looking_for_gender TEXT NOT NULL DEFAULT 'all',
      school_code TEXT NOT NULL,
      major TEXT NOT NULL DEFAULT '',
      cohort TEXT NOT NULL DEFAULT 'K23',
      area TEXT NOT NULL DEFAULT '',
      intent TEXT NOT NULL DEFAULT 'both',
      verified INTEGER NOT NULL DEFAULT 1,
      avatar TEXT NOT NULL DEFAULT '/assets/avatars/me-default.svg',
      mbti TEXT NOT NULL DEFAULT '',
      zodiac TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      looking_for TEXT NOT NULL DEFAULT '',
      interests_json TEXT NOT NULL DEFAULT '[]',
      prompts_json TEXT NOT NULL DEFAULT '[]',
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      show_on_cover INTEGER NOT NULL DEFAULT 1,
      is_seed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      last_active_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_seed ON users(is_seed);
    CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_code);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS otp_challenges (
      email TEXT PRIMARY KEY,
      salt TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS swipes (
      swiper_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      action TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (swiper_id, target_id),
      FOREIGN KEY (swiper_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_swipes_target ON swipes(target_id, action);

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      user_a_id TEXT NOT NULL,
      user_b_id TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'both',
      created_at INTEGER NOT NULL,
      UNIQUE (user_a_id, user_b_id),
      FOREIGN KEY (user_a_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (user_b_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_matches_a ON matches(user_a_id);
    CREATE INDEX IF NOT EXISTS idx_matches_b ON matches(user_b_id);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'text',
      text TEXT NOT NULL DEFAULT '',
      invite_json TEXT,
      created_at INTEGER NOT NULL,
      read_at INTEGER,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_match ON messages(match_id, created_at);

    CREATE TABLE IF NOT EXISTS hangouts (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      intent TEXT NOT NULL DEFAULT 'friends',
      spot TEXT NOT NULL,
      time_text TEXT NOT NULL,
      host_id TEXT NOT NULL,
      host_school TEXT NOT NULL,
      max_slots INTEGER NOT NULL DEFAULT 4,
      description TEXT NOT NULL DEFAULT '',
      is_seed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hangout_participants (
      hangout_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (hangout_id, user_id),
      FOREIGN KEY (hangout_id) REFERENCES hangouts(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS blocks_reports (
      reporter_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT 'Ẩn / Báo cáo hồ sơ',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (reporter_id, target_id),
      FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  dbInstance = db;
  // Safe additive migration for existing SQLite databases created before show_on_cover
  try {
    db.exec('ALTER TABLE users ADD COLUMN show_on_cover INTEGER NOT NULL DEFAULT 1;');
  } catch {
    // Column already exists
  }
  seedDemoRecordsIfEnabled(db);
  migrateLegacyJsonIfNeeded(db);
  return dbInstance;
}

function seedDemoRecordsIfEnabled(db) {
  if (!ENABLE_DEMO_PROFILES) return;
  const now = Date.now();
  const upsertUser = db.prepare(`
    INSERT OR IGNORE INTO users (
      id, email, name, age, gender, looking_for_gender, school_code, major, cohort,
      area, intent, verified, avatar, mbti, zodiac, bio, looking_for,
      interests_json, prompts_json, onboarding_completed, is_seed, created_at, last_active_at
    ) VALUES (?, ?, ?, ?, ?, 'all', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
  `);

  for (const p of SEED_PROFILES) {
    upsertUser.run(
      p.id,
      p.studentEmail.toLowerCase(),
      p.name,
      p.age,
      p.gender,
      p.schoolCode,
      p.major,
      p.cohort,
      p.area,
      p.intent,
      p.avatar,
      p.mbti || '',
      p.zodiac || '',
      p.bio,
      p.lookingFor || '',
      JSON.stringify(p.interests || []),
      JSON.stringify(p.prompts || []),
      now - 1000 * 60 * 60 * 48,
      p.online ? now : now - 1000 * 60 * 90
    );
  }

  const insertHangout = db.prepare(`
    INSERT OR IGNORE INTO hangouts (
      id, title, category, intent, spot, time_text, host_id, host_school,
      max_slots, description, is_seed, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const insertPart = db.prepare(`
    INSERT OR IGNORE INTO hangout_participants (hangout_id, user_id, joined_at) VALUES (?, ?, ?)
  `);

  SEED_HANGOUTS.forEach((h, idx) => {
    insertHangout.run(
      h.id,
      h.title,
      h.category,
      h.intent || 'friends',
      h.spot,
      h.timeText,
      h.hostId,
      h.hostSchool,
      h.maxSlots,
      h.description || '',
      now - (idx + 1) * 1000 * 60 * 60
    );
    for (const pid of h.participants || []) {
      insertPart.run(h.id, pid, now - 1000 * 60 * 30);
    }
  });
}

function migrateLegacyJsonIfNeeded(db) {
  if (!fs.existsSync(LEGACY_JSON_PATH)) return;
  const realCount = db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_seed = 0').get().c;
  if (realCount > 0) return;

  try {
    const raw = JSON.parse(fs.readFileSync(LEGACY_JSON_PATH, 'utf8'));
    if (!raw || raw.version !== 2 || !raw.accounts) return;

    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (
        id, email, name, age, gender, looking_for_gender, school_code, major, cohort,
        area, intent, verified, avatar, mbti, zodiac, bio, looking_for,
        interests_json, prompts_json, onboarding_completed, is_seed, created_at, last_active_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);

    for (const [email, acc] of Object.entries(raw.accounts)) {
      const u = acc?.user;
      if (!u || !validateUdnStudentEmail(email).valid) continue;
      insertUser.run(
        u.id,
        email.toLowerCase(),
        u.name || 'Sinh viên ĐHĐN',
        Number(u.age) || 20,
        u.gender || 'male',
        u.lookingForGender || 'all',
        u.schoolCode || 'DUT',
        u.major || '',
        u.cohort || 'K23',
        u.area || '',
        u.intent || 'both',
        u.avatar || '/assets/avatars/me-default.svg',
        u.mbti || '',
        u.zodiac || '',
        u.bio || '',
        u.lookingFor || '',
        JSON.stringify(u.interests || []),
        JSON.stringify(u.prompts || []),
        u.onboardingCompleted ? 1 : 0,
        acc.createdAt || Date.now(),
        acc.lastLoginAt || Date.now()
      );
    }
  } catch {
    // Ignore legacy migration errors silently
  }
}

export function getSeedMetaById(id) {
  return SEED_PROFILES.find((p) => p.id === id) || null;
}

export function getUserById(userId) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return rowToUser(row);
}

export function getUserByEmail(email) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE email = ? AND is_seed = 0').get(email.toLowerCase());
  return rowToUser(row);
}

export function touchUserActivity(userId) {
  const db = getDb();
  db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(Date.now(), userId);
}

export function getAccountSavedStats(userId) {
  const db = getDb();
  const matchesCount = db
    .prepare('SELECT COUNT(*) AS c FROM matches WHERE user_a_id = ? OR user_b_id = ?')
    .get(userId, userId).c;
  const hangoutsCount = db
    .prepare(
      `SELECT COUNT(DISTINCT h.id) AS c
       FROM hangouts h
       LEFT JOIN hangout_participants hp ON hp.hangout_id = h.id AND hp.user_id = ?
       WHERE h.host_id = ? OR hp.user_id IS NOT NULL`
    )
    .get(userId, userId).c;
  const swipesCount = db
    .prepare('SELECT COUNT(*) AS c FROM swipes WHERE swiper_id = ?')
    .get(userId).c;
  return { matchesCount, hangoutsCount, swipesCount };
}

export function createOtpChallengeRecord(email) {
  const db = getDb();
  const now = Date.now();
  const code = String(crypto.randomInt(100000, 999999));
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashSha256(`${salt}:${code}`);
  const expiresAt = now + OTP_TTL_MS;

  db.prepare(`
    INSERT INTO otp_challenges (email, salt, code_hash, attempts, created_at, expires_at)
    VALUES (?, ?, ?, 0, ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      salt = excluded.salt,
      code_hash = excluded.code_hash,
      attempts = 0,
      created_at = excluded.created_at,
      expires_at = excluded.expires_at
  `).run(email, salt, codeHash, now, expiresAt);

  return { code, expiresInSec: Math.round(OTP_TTL_MS / 1000) };
}

function seedStarterMatchForNewDemoUser(db, user) {
  if (!ENABLE_DEMO_PROFILES) return;
  const starterSeed = db.prepare('SELECT id FROM users WHERE id = ? AND is_seed = 1').get('sv-hoangphuc');
  if (!starterSeed) return;

  const now = Date.now();
  const [a, b] = [user.id, 'sv-hoangphuc'].sort();
  const matchId = `match-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(`
    INSERT OR IGNORE INTO swipes (swiper_id, target_id, action, note, created_at)
    VALUES (?, 'sv-hoangphuc', 'like', '', ?)
  `).run(user.id, now - 1000 * 60 * 35);

  db.prepare(`
    INSERT OR IGNORE INTO matches (id, user_a_id, user_b_id, mode, created_at)
    VALUES (?, ?, ?, 'friends', ?)
  `).run(matchId, a, b, now - 1000 * 60 * 35);

  const created = db
    .prepare('SELECT id FROM matches WHERE user_a_id = ? AND user_b_id = ?')
    .get(a, b);
  if (created) {
    const msgCount = db.prepare('SELECT COUNT(*) AS c FROM messages WHERE match_id = ?').get(created.id).c;
    if (msgCount === 0) {
      db.prepare(`
        INSERT INTO messages (id, match_id, sender_id, type, text, created_at)
        VALUES (?, ?, 'sv-hoangphuc', 'text', ?, ?)
      `).run(
        `msg-${crypto.randomUUID().slice(0, 8)}`,
        created.id,
        `Heyy ${user.name}! Chào mừng đồng môn ${user.schoolName} vào UDN Match 📸 Mình bên VKU Hòa Quý đây, hôm nào rảnh lập kèo đi cafe hoặc photowalk Đà Nẵng nha!`,
        now - 1000 * 60 * 32
      );
    }
  }
}

export function verifyOtpChallengeAndCreateSession(rawEmail, rawCode, profileSetup = {}) {
  const check = validateUdnStudentEmail(rawEmail);
  if (!check.valid) return { ok: false, error: check.error };

  const { email, localPart, school } = check;
  const code = String(rawCode || '').trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: 'Mã xác thực OTP phải gồm đúng 6 chữ số.' };
  }

  const db = getDb();
  const challenge = db.prepare('SELECT * FROM otp_challenges WHERE email = ?').get(email);
  if (!challenge) {
    return { ok: false, error: 'Chưa có mã OTP hoặc mã đã hết hạn. Vui lòng yêu cầu gửi mã mới.' };
  }

  if (Date.now() > challenge.expires_at) {
    db.prepare('DELETE FROM otp_challenges WHERE email = ?').run(email);
    return { ok: false, error: 'Mã OTP đã hết hạn sau 5 phút. Vui lòng yêu cầu gửi mã mới.' };
  }

  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    db.prepare('DELETE FROM otp_challenges WHERE email = ?').run(email);
    return { ok: false, error: 'Bạn đã nhập sai quá 5 lần. Vui lòng yêu cầu mã OTP mới.' };
  }

  const candidateBuf = Buffer.from(hashSha256(`${challenge.salt}:${code}`), 'hex');
  const expectedBuf = Buffer.from(challenge.code_hash, 'hex');
  const okMatch =
    candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf);

  if (!okMatch) {
    const nextAttempts = challenge.attempts + 1;
    db.prepare('UPDATE otp_challenges SET attempts = ? WHERE email = ?').run(nextAttempts, email);
    const remain = OTP_MAX_ATTEMPTS - nextAttempts;
    return {
      ok: false,
      error:
        remain > 0
          ? `Mã OTP chưa đúng. Bạn còn ${remain} lần thử.`
          : 'Bạn đã nhập sai quá số lần cho phép. Vui lòng gửi lại mã mới.'
    };
  }

  // Consume OTP immediately
  db.prepare('DELETE FROM otp_challenges WHERE email = ?').run(email);

  const now = Date.now();
  let existingRow = db.prepare('SELECT * FROM users WHERE email = ? AND is_seed = 0').get(email);
  let isNewAccount = false;

  if (!existingRow) {
    isNewAccount = true;
    const userId = `sv-${hashSha256(email).slice(0, 12)}`;
    const cleanName =
      typeof profileSetup.name === 'string' && profileSetup.name.trim().length >= 2
        ? profileSetup.name.trim().slice(0, 60)
        : guessNameFromEmail(localPart);
    const ageNum = Number(profileSetup.age);
    const cleanAge = ageNum >= 18 && ageNum <= 30 ? ageNum : 20;
    const cleanGender = ['male', 'female', 'other'].includes(profileSetup.gender)
      ? profileSetup.gender
      : 'male';
    const cleanIntent = ['love', 'friends', 'both'].includes(profileSetup.intent)
      ? profileSetup.intent
      : 'both';
    const cleanMajor =
      typeof profileSetup.major === 'string' && profileSetup.major.trim()
        ? profileSetup.major.trim().slice(0, 80)
        : 'Sinh viên Đại học Đà Nẵng';
    const cleanCohort =
      typeof profileSetup.cohort === 'string' && profileSetup.cohort.trim()
        ? profileSetup.cohort.trim().slice(0, 20)
        : 'K23';

    db.prepare(`
      INSERT INTO users (
        id, email, name, age, gender, looking_for_gender, school_code, major, cohort,
        area, intent, verified, avatar, mbti, zodiac, bio, looking_for,
        interests_json, prompts_json, onboarding_completed, is_seed, created_at, last_active_at
      ) VALUES (?, ?, ?, ?, ?, 'all', ?, ?, ?, ?, ?, 1, '/assets/avatars/me-default.svg', 'ENFP', 'Thiên Bình', ?, ?, ?, ?, 1, 0, ?, ?)
    `).run(
      userId,
      email,
      cleanName,
      cleanAge,
      cleanGender,
      school.code,
      cleanMajor,
      cleanCohort,
      school.area,
      cleanIntent,
      `Sinh viên ${school.name} (ĐH Đà Nẵng), thích cà phê chạy deadline, dạo biển Mỹ Khê và kết nối đồng môn hợp gu quanh thành phố.`,
      'Tìm người yêu chân thành hoặc bạn mới cùng đi cafe, học nhóm và khám phá Đà Nẵng',
      JSON.stringify(['Cà phê chạy deadline', 'Biển Mỹ Khê', 'Food tour Đà Nẵng', 'Cầu lông', 'Coding / Tech']),
      JSON.stringify([
        {
          question: 'Quán ăn tủ ở Đà Nẵng của mình là...',
          answer: 'Mì Quảng buổi sáng và kem bơ chợ Bắc Mỹ An buổi chiều!'
        },
        {
          question: 'Cuối tuần lý tưởng của mình...',
          answer: 'Sáng ngồi cafe chạy bài, chiều chạy xe ra biển Mỹ Khê hóng gió.'
        }
      ]),
      now,
      now
    );

    existingRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (typeof profileSetup.avatar === 'string' && profileSetup.avatar.startsWith('data:image/')) {
      try {
        const savedAvatar = saveAvatarToDb(userId, profileSetup.avatar);
        if (savedAvatar) {
          db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(savedAvatar, userId);
          existingRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
        }
      } catch {
        // Keep default avatar if upload exceeds size limit
      }
    }
    seedStarterMatchForNewDemoUser(db, rowToUser(existingRow));
  } else {
    db.prepare('UPDATE users SET last_active_at = ?, verified = 1 WHERE id = ?').run(now, existingRow.id);
    existingRow = db.prepare('SELECT * FROM users WHERE id = ?').get(existingRow.id);
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSha256(rawToken);
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, existingRow.id, now, now + SESSION_TTL_MS);

  // Clean expired sessions opportunistically
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);

  return {
    ok: true,
    token: rawToken,
    user: rowToUser(existingRow),
    isNewAccount
  };
}

/**
 * Returns ONLY real registered students' uploaded photos who opted into the public cover showcase.
 * Never returns AI seed portraits, emails, or personal bios.
 */
export function getPublicCoverPhotos(limit = 12) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, avatar, school_code
       FROM users
       WHERE is_seed = 0
         AND show_on_cover = 1
         AND avatar LIKE '/api/uploads/%'
       ORDER BY last_active_at DESC
       LIMIT ?`
    )
    .all(limit);

  return rows.map((r) => {
    const school = getSchoolByCode(r.school_code);
    return {
      id: r.id,
      avatar: r.avatar,
      schoolCode: r.school_code,
      schoolName: school.name,
      schoolColor: school.color
    };
  });
}

export function isPublicCoverUpload(uploadId) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT 1 FROM users u
       JOIN uploads up ON up.user_id = u.id
       WHERE up.id = ? AND u.is_seed = 0 AND u.show_on_cover = 1 AND u.avatar = ?`
    )
    .get(uploadId, `/api/uploads/${uploadId}`);
  return Boolean(row);
}

export function getUserBySessionToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const db = getDb();
  const tokenHash = hashSha256(rawToken);
  const now = Date.now();

  const row = db
    .prepare(
      `SELECT u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_seed = 0`
    )
    .get(tokenHash, now);

  if (!row) return null;
  return rowToUser(row);
}

export function revokeSessionToken(rawToken) {
  if (!rawToken) return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSha256(rawToken));
}

export function deleteUserAccountPermanently(userId) {
  const db = getDb();
  db.prepare('DELETE FROM users WHERE id = ? AND is_seed = 0').run(userId);
}

export function saveAvatarToDb(userId, dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (!dataUrl.startsWith('data:image/')) return dataUrl;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!match) return null;
  const rawType = match[1].toLowerCase();
  const mimeType = rawType === 'jpg' ? 'image/jpeg' : `image/${rawType}`;
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error('Ảnh đại diện vượt quá 5MB.');
  }

  const db = getDb();
  const uploadId = `avt-${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
  db.prepare(`
    INSERT INTO uploads (id, user_id, mime_type, data, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(uploadId, userId, mimeType, buffer, Date.now());

  return `/api/uploads/${uploadId}`;
}

export function getUploadById(uploadId) {
  const db = getDb();
  return db.prepare('SELECT mime_type, data FROM uploads WHERE id = ?').get(uploadId) || null;
}

export function updateUserProfile(userId, body) {
  const db = getDb();
  const current = getUserById(userId);
  if (!current) return null;

  const nextName = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : current.name;
  const ageNum = Number(body.age);
  const nextAge = body.age !== undefined && ageNum >= 18 && ageNum <= 30 ? ageNum : current.age;
  const nextGender = ['male', 'female', 'other'].includes(body.gender) ? body.gender : current.gender;
  const nextLookingForGender = ['all', 'female', 'male'].includes(body.lookingForGender)
    ? body.lookingForGender
    : current.lookingForGender;
  const nextMajor = typeof body.major === 'string' ? body.major.trim().slice(0, 80) : current.major;
  const nextCohort = typeof body.cohort === 'string' ? body.cohort.trim().slice(0, 20) : current.cohort;
  const nextArea = typeof body.area === 'string' && body.area ? body.area : current.area;
  const nextIntent = ['love', 'friends', 'both'].includes(body.intent) ? body.intent : current.intent;
  const nextBio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 400) : current.bio;
  const nextLookingFor =
    typeof body.lookingFor === 'string' ? body.lookingFor.trim().slice(0, 240) : current.lookingFor;
  const nextMbti = typeof body.mbti === 'string' ? body.mbti.trim().slice(0, 10) : current.mbti;
  const nextZodiac = typeof body.zodiac === 'string' ? body.zodiac.trim().slice(0, 30) : current.zodiac;
  const nextInterests = Array.isArray(body.interests)
    ? body.interests.slice(0, 8).map((x) => String(x))
    : current.interests;
  const nextPrompts = Array.isArray(body.prompts)
    ? body.prompts
        .filter((p) => p && typeof p.question === 'string' && typeof p.answer === 'string')
        .slice(0, 3)
        .map((p) => ({
          question: p.question.trim().slice(0, 120),
          answer: p.answer.trim().slice(0, 260)
        }))
    : current.prompts;

  let nextAvatar = current.avatar;
  if (typeof body.avatar === 'string' && body.avatar) {
    const saved = saveAvatarToDb(userId, body.avatar);
    if (saved) nextAvatar = saved;
  }

  const nextOnboarding = body.onboardingCompleted === true ? 1 : current.onboardingCompleted ? 1 : 0;
  const nextShowOnCover =
    typeof body.showOnCover === 'boolean' ? (body.showOnCover ? 1 : 0) : current.showOnCover ? 1 : 0;

  db.prepare(`
    UPDATE users SET
      name = ?, age = ?, gender = ?, looking_for_gender = ?, major = ?, cohort = ?,
      area = ?, intent = ?, avatar = ?, mbti = ?, zodiac = ?, bio = ?, looking_for = ?,
      interests_json = ?, prompts_json = ?, onboarding_completed = ?, show_on_cover = ?, last_active_at = ?
    WHERE id = ?
  `).run(
    nextName,
    nextAge,
    nextGender,
    nextLookingForGender,
    nextMajor,
    nextCohort,
    nextArea,
    nextIntent,
    nextAvatar,
    nextMbti,
    nextZodiac,
    nextBio,
    nextLookingFor,
    JSON.stringify(nextInterests),
    JSON.stringify(nextPrompts),
    nextOnboarding,
    nextShowOnCover,
    Date.now(),
    userId
  );

  return getUserById(userId);
}

export function computeCompatibility(viewer, candidate) {
  let score = 68;
  const userInterests = new Set(viewer.interests || []);
  const shared = (candidate.interests || []).filter((i) => userInterests.has(i));
  score += Math.min(shared.length * 6, 18);

  if (viewer.intent === 'both' || candidate.intent === 'both' || viewer.intent === candidate.intent) {
    score += 7;
  }
  if (viewer.area && candidate.area && viewer.area === candidate.area) {
    score += 5;
  } else if (viewer.schoolCode === candidate.schoolCode) {
    score += 4;
  }
  return {
    score: Math.min(99, score),
    sharedInterests: shared
  };
}

export function enrichProfileForViewer(viewer, candidate, likesViewer = false) {
  const seed = candidate.isSeed ? getSeedMetaById(candidate.id) : null;
  const { score, sharedInterests } = computeCompatibility(viewer, candidate);
  const online = seed
    ? Boolean(seed.online)
    : Date.now() - (candidate.lastActiveAt || 0) < 1000 * 60 * 15;
  const distanceKm = seed ? seed.distanceKm : candidate.area === viewer.area ? 0.8 : 2.3;

  return {
    id: candidate.id,
    name: candidate.name,
    age: candidate.age,
    gender: candidate.gender,
    schoolCode: candidate.schoolCode,
    schoolName: candidate.schoolName,
    schoolFullName: candidate.schoolFullName,
    schoolColor: candidate.schoolColor,
    schoolBg: candidate.schoolBg,
    major: candidate.major,
    cohort: candidate.cohort,
    area: candidate.area,
    distanceKm,
    intent: candidate.intent,
    verified: candidate.verified,
    avatar: candidate.avatar,
    mbti: candidate.mbti,
    zodiac: candidate.zodiac,
    bio: candidate.bio,
    lookingFor: candidate.lookingFor,
    interests: candidate.interests,
    prompts: candidate.prompts,
    likesCurrentUser: likesViewer,
    online,
    isSeed: candidate.isSeed,
    compatibility: score,
    sharedInterests
  };
}

function getBlockedSetForUser(db, userId) {
  const rows = db
    .prepare(
      `SELECT target_id AS other_id FROM blocks_reports WHERE reporter_id = ?
       UNION
       SELECT reporter_id AS other_id FROM blocks_reports WHERE target_id = ?`
    )
    .all(userId, userId);
  return new Set(rows.map((r) => r.other_id));
}

export function recordSwipe(swiperId, targetId, action, note = '') {
  const db = getDb();
  const swiper = getUserById(swiperId);
  const target = getUserById(targetId);
  if (!swiper || !target || swiperId === targetId) {
    return { error: 'Không tìm thấy hồ sơ sinh viên.', status: 404 };
  }
  if (!ENABLE_DEMO_PROFILES && target.isSeed) {
    return { error: 'Không tìm thấy hồ sơ sinh viên.', status: 404 };
  }

  const now = Date.now();
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 220) : '';

  db.prepare(`
    INSERT INTO swipes (swiper_id, target_id, action, note, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(swiper_id, target_id) DO UPDATE SET
      action = excluded.action,
      note = excluded.note,
      created_at = excluded.created_at
  `).run(swiperId, targetId, action, cleanNote, now);

  const [userA, userB] = [swiperId, targetId].sort();
  let existingMatch = db
    .prepare('SELECT * FROM matches WHERE user_a_id = ? AND user_b_id = ?')
    .get(userA, userB);

  let matched = false;
  let newMatchRecord = null;
  let notifyPartnerIds = [];

  if (!existingMatch && (action === 'like' || action === 'superlike')) {
    const targetSeed = target.isSeed ? getSeedMetaById(target.id) : null;
    const reciprocalSwipe = db
      .prepare(
        `SELECT action FROM swipes
         WHERE swiper_id = ? AND target_id = ? AND action IN ('like', 'superlike')`
      )
      .get(targetId, swiperId);

    // Real 2-way mutual matching for real ĐHĐN accounts!
    // (For local demo seed profiles, allow superlike or likesCurrentUser to demo matching)
    const isMutual = target.isSeed
      ? action === 'superlike' || (action === 'like' && Boolean(targetSeed?.likesCurrentUser))
      : Boolean(reciprocalSwipe);

    if (isMutual) {
      matched = true;
      const matchId = `match-${crypto.randomUUID().slice(0, 8)}`;
      const mode = action === 'superlike' ? 'superlike' : target.intent || 'both';
      db.prepare(`
        INSERT INTO matches (id, user_a_id, user_b_id, mode, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(matchId, userA, userB, mode, now);

      const createdMessages = [];
      if (cleanNote) {
        const noteMsg = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          senderId: swiperId,
          type: 'text',
          text: cleanNote,
          createdAt: now - 500
        };
        db.prepare(`
          INSERT INTO messages (id, match_id, sender_id, type, text, created_at)
          VALUES (?, ?, ?, 'text', ?, ?)
        `).run(noteMsg.id, matchId, swiperId, noteMsg.text, noteMsg.createdAt);
        createdMessages.push(noteMsg);
      }

      // Only send auto-greeting if partner is a local demo seed profile (never fake messages for real students!)
      if (target.isSeed) {
        const greetMsg = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          senderId: target.id,
          type: 'text',
          text: targetSeed?.replyPersona?.greeting || `Chào ${swiper.name}! Tụi mình match rồi nè 😊`,
          createdAt: now
        };
        db.prepare(`
          INSERT INTO messages (id, match_id, sender_id, type, text, created_at)
          VALUES (?, ?, ?, 'text', ?, ?)
        `).run(greetMsg.id, matchId, target.id, greetMsg.text, greetMsg.createdAt);
        createdMessages.push(greetMsg);
      } else {
        notifyPartnerIds = [targetId];
      }

      newMatchRecord = {
        id: matchId,
        profile: enrichProfileForViewer(swiper, target, true),
        messages: createdMessages
      };
    } else if (!target.isSeed) {
      // One-sided real student like -> notify target real-time so their "Thích bạn" count updates!
      notifyPartnerIds = [targetId];
    }
  }

  touchUserActivity(swiperId);
  return {
    ok: true,
    matched,
    match: newMatchRecord,
    notifyPartnerIds,
    targetIsReal: !target.isSeed
  };
}

export function rewindLastPass(userId) {
  const db = getDb();
  const lastPass = db
    .prepare(
      `SELECT target_id FROM swipes
       WHERE swiper_id = ? AND action = 'pass'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId);
  if (!lastPass) {
    return { error: 'Chưa có hồ sơ nào vừa bỏ qua để quay lại.', status: 400 };
  }
  db.prepare('DELETE FROM swipes WHERE swiper_id = ? AND target_id = ?').run(userId, lastPass.target_id);
  return { ok: true, restoredId: lastPass.target_id };
}

export function resetSkippedSwipes(userId) {
  const db = getDb();
  db.prepare(`
    DELETE FROM swipes
    WHERE swiper_id = ?
      AND action = 'pass'
  `).run(userId);
  return { ok: true };
}

export function getMatchMessagesForUser(userId, matchId) {
  const db = getDb();
  const match = db
    .prepare('SELECT * FROM matches WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)')
    .get(matchId, userId, userId);
  if (!match) return null;

  const partnerId = match.user_a_id === userId ? match.user_b_id : match.user_a_id;
  const viewer = getUserById(userId);
  const partner = getUserById(partnerId);

  // Mark incoming messages as read
  db.prepare(
    `UPDATE messages SET read_at = ?
     WHERE match_id = ? AND sender_id != ? AND read_at IS NULL`
  ).run(Date.now(), matchId, userId);

  const rows = db
    .prepare('SELECT * FROM messages WHERE match_id = ? ORDER BY created_at ASC')
    .all(matchId);

  const messages = rows.map((r) => ({
    id: r.id,
    senderId: r.sender_id,
    type: r.type,
    text: r.text,
    invite: safeJsonParse(r.invite_json, undefined),
    createdAt: r.created_at
  }));

  return {
    matchId: match.id,
    partnerId,
    partnerIsReal: Boolean(partner && !partner.isSeed),
    profile: partner ? enrichProfileForViewer(viewer, partner, true) : null,
    messages
  };
}

export function createChatMessage(userId, matchId, payload) {
  const db = getDb();
  const match = db
    .prepare('SELECT * FROM matches WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)')
    .get(matchId, userId, userId);
  if (!match) return { error: 'Không tìm thấy cuộc trò chuyện.', status: 404 };

  const partnerId = match.user_a_id === userId ? match.user_b_id : match.user_a_id;
  const partner = getUserById(partnerId);

  const type = payload.type === 'date_invite' ? 'date_invite' : 'text';
  const text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 800) : '';
  if (type === 'text' && !text) {
    return { error: 'Tin nhắn không được để trống.', status: 400 };
  }

  const msg = {
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    senderId: userId,
    type,
    text:
      type === 'date_invite'
        ? text || `Mời bạn hẹn gặp tại ${payload.invite?.spotName || 'Đà Nẵng'}`
        : text,
    invite: type === 'date_invite' ? payload.invite : undefined,
    createdAt: Date.now()
  };

  db.prepare(`
    INSERT INTO messages (id, match_id, sender_id, type, text, invite_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    msg.id,
    matchId,
    userId,
    msg.type,
    msg.text,
    msg.invite ? JSON.stringify(msg.invite) : null,
    msg.createdAt
  );

  touchUserActivity(userId);
  return {
    ok: true,
    message: msg,
    partnerId,
    partnerIsSeed: Boolean(partner?.isSeed)
  };
}

export function buildContextualReply(profile, incomingMessage) {
  const text = (incomingMessage?.text || '').toLowerCase();
  const school = getSchoolByCode(profile.schoolCode);
  const seed = getSeedMetaById(profile.id);

  if (incomingMessage?.type === 'date_invite') {
    const spot = incomingMessage.invite?.spotName || 'chỗ đó';
    const time = incomingMessage.invite?.timeText || 'cuối tuần này';
    return `Ôi thích quá! Kèo đi ${spot} vào ${time} nghe siêu ổn luôn á ✨ Mình chốt đơn nha, trước khi đi tụi mình nhắn lại nhắc nhau hen!`;
  }
  if (text.includes('cafe') || text.includes('cà phê') || text.includes('deadline')) {
    return `Chốt kèo cà phê liền! Quanh khu ${profile.area} mình biết mấy quán yên tĩnh mà nước ngon lắm, khi nào bạn rảnh tụi mình ngồi chạy bài chung nha ☕`;
  }
  if (text.includes('biển') || text.includes('mỹ khê') || text.includes('hoàng hôn')) {
    return `Mê nhất là đi dạo biển Mỹ Khê lúc chiều mát luôn á 🌊 Chiều nào hết tiết ở ${school.name} tụi mình hẹn ra biển hóng gió nha!`;
  }
  if (text.includes('ăn') || text.includes('kem bơ') || text.includes('bánh tráng') || text.includes('mì quảng')) {
    return `Nhắc đồ ăn Đà Nẵng là đúng điểm yếu của mình rồi 😄 Bữa nào tụi mình làm một tour ăn vặt chuẩn sinh viên ở chợ Bắc Mỹ An hoặc Hải Châu không?`;
  }
  if (text.includes('cầu lông') || text.includes('chạy bộ') || text.includes('thể thao')) {
    return `Quá xịn luôn! Mình đang cần đồng đội tập thể thao cho đỡ lười đây, tuần này bạn trống tối nào? 🏸`;
  }
  if (text.includes('chào') || text.includes('hello') || text.includes('hi') || text.includes('làm quen')) {
    return seed?.replyPersona?.greeting || `Chào bạn nha! Rất vui được làm quen với đồng môn ĐHĐN 😊`;
  }

  const pool = seed?.replyPersona?.replies || [
    `Nghe thú vị quá! Bạn đang học ngành gì bên trường bạn thế?`,
    `Tụi mình hợp vibe ghê á, cuối tuần này bạn có dự định gì chưa?`
  ];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function createDemoSeedReplyIfApplicable(userId, matchId) {
  const db = getDb();
  const match = db
    .prepare('SELECT * FROM matches WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)')
    .get(matchId, userId, userId);
  if (!match) return { error: 'Không tìm thấy cuộc trò chuyện.', status: 404 };

  const partnerId = match.user_a_id === userId ? match.user_b_id : match.user_a_id;
  const partner = getUserById(partnerId);
  if (!partner) return { error: 'Không tìm thấy sinh viên.', status: 404 };

  // Never simulate bot replies for real human ĐHĐN student accounts!
  if (!partner.isSeed) {
    return { ok: true, skipped: true, message: null };
  }

  const lastRow = db
    .prepare(
      `SELECT * FROM messages WHERE match_id = ? AND sender_id = ? ORDER BY created_at DESC LIMIT 1`
    )
    .get(matchId, userId);

  const incoming = lastRow
    ? {
        type: lastRow.type,
        text: lastRow.text,
        invite: safeJsonParse(lastRow.invite_json, undefined)
      }
    : null;

  const replyMsg = {
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    senderId: partner.id,
    type: 'text',
    text: buildContextualReply(partner, incoming),
    createdAt: Date.now()
  };

  db.prepare(`
    INSERT INTO messages (id, match_id, sender_id, type, text, created_at)
    VALUES (?, ?, ?, 'text', ?, ?)
  `).run(replyMsg.id, matchId, partner.id, replyMsg.text, replyMsg.createdAt);

  return { ok: true, skipped: false, message: replyMsg };
}

export function deleteMatchForUser(userId, matchId) {
  const db = getDb();
  const match = db
    .prepare('SELECT * FROM matches WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)')
    .get(matchId, userId, userId);
  if (!match) return null;
  const partnerId = match.user_a_id === userId ? match.user_b_id : match.user_a_id;
  db.prepare('DELETE FROM matches WHERE id = ?').run(matchId);
  return { partnerId };
}

export function createHangoutRecord(user, body) {
  const db = getDb();
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const spot = typeof body.spot === 'string' ? body.spot.trim() : '';
  const timeText = typeof body.timeText === 'string' ? body.timeText.trim() : '';
  if (!title || !spot || !timeText) {
    return { error: 'Vui lòng nhập đầy đủ tiêu đề, địa điểm và thời gian.', status: 400 };
  }

  const id = `keo-${crypto.randomUUID().slice(0, 8)}`;
  const now = Date.now();
  const maxSlots = Math.max(2, Math.min(12, Number(body.maxSlots) || 4));
  const category = String(body.category || 'Đi chơi').slice(0, 30);
  const intent = ['friends', 'love', 'both'].includes(body.intent) ? body.intent : 'friends';
  const description = String(body.description || '').trim().slice(0, 260);

  db.prepare(`
    INSERT INTO hangouts (
      id, title, category, intent, spot, time_text, host_id, host_school,
      max_slots, description, is_seed, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    title.slice(0, 100),
    category,
    intent,
    spot.slice(0, 100),
    timeText.slice(0, 60),
    user.id,
    user.schoolCode,
    maxSlots,
    description,
    now
  );

  db.prepare(`
    INSERT INTO hangout_participants (hangout_id, user_id, joined_at) VALUES (?, ?, ?)
  `).run(id, user.id, now);

  return { ok: true, id };
}

export function toggleJoinHangoutRecord(userId, hangoutId) {
  const db = getDb();
  const hangout = db.prepare('SELECT * FROM hangouts WHERE id = ?').get(hangoutId);
  if (!hangout) return { error: 'Không tìm thấy kèo này.', status: 404 };

  const exists = db
    .prepare('SELECT 1 FROM hangout_participants WHERE hangout_id = ? AND user_id = ?')
    .get(hangoutId, userId);

  if (exists) {
    db.prepare('DELETE FROM hangout_participants WHERE hangout_id = ? AND user_id = ?').run(
      hangoutId,
      userId
    );
    return { ok: true, joined: false };
  }

  const currentCount = db
    .prepare('SELECT COUNT(*) AS c FROM hangout_participants WHERE hangout_id = ?')
    .get(hangoutId).c;
  if (currentCount >= hangout.max_slots) {
    return { error: 'Kèo này đã đủ số lượng thành viên rồi!', status: 400 };
  }

  db.prepare('INSERT INTO hangout_participants (hangout_id, user_id, joined_at) VALUES (?, ?, ?)').run(
    hangoutId,
    userId,
    Date.now()
  );
  return { ok: true, joined: true };
}

export function deleteHangoutRecord(userId, hangoutId) {
  const db = getDb();
  const hangout = db.prepare('SELECT host_id FROM hangouts WHERE id = ?').get(hangoutId);
  if (!hangout) return { error: 'Không tìm thấy kèo này.', status: 404 };
  if (hangout.host_id !== userId) {
    return { error: 'Bạn chỉ có thể xóa kèo do chính bạn đã đăng.', status: 403 };
  }
  db.prepare('DELETE FROM hangouts WHERE id = ?').run(hangoutId);
  return { ok: true };
}

export function blockAndReportUser(reporterId, targetId, reason = '') {
  const db = getDb();
  const target = getUserById(targetId);
  if (!target) return { error: 'Không tìm thấy hồ sơ sinh viên.', status: 404 };

  db.prepare(`
    INSERT INTO blocks_reports (reporter_id, target_id, reason, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(reporter_id, target_id) DO UPDATE SET
      reason = excluded.reason,
      created_at = excluded.created_at
  `).run(reporterId, targetId, String(reason || 'Ẩn / Báo cáo hồ sơ').slice(0, 200), Date.now());

  const [a, b] = [reporterId, targetId].sort();
  db.prepare('DELETE FROM matches WHERE user_a_id = ? AND user_b_id = ?').run(a, b);
  return { ok: true };
}

export function getPublicAuthSummary() {
  const db = getDb();
  const realCount = db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_seed = 0').get().c;
  const seedCount = ENABLE_DEMO_PROFILES
    ? db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_seed = 1').get().c
    : 0;
  const activeReal = db
    .prepare('SELECT COUNT(*) AS c FROM users WHERE is_seed = 0 AND last_active_at > ?')
    .get(Date.now() - 1000 * 60 * 15).c;

  return {
    schools: UDN_SCHOOLS,
    stats: {
      totalStudents: ENABLE_DEMO_PROFILES ? realCount + seedCount + 148 : realCount,
      activeNow: ENABLE_DEMO_PROFILES ? activeReal + 41 : Math.max(1, activeReal)
    },
    demoProfilesEnabled: ENABLE_DEMO_PROFILES
  };
}

export function getBootstrapPayload(userId, filters = {}) {
  const db = getDb();
  const user = getUserById(userId);
  if (!user) return null;

  const blockedSet = getBlockedSetForUser(db, userId);

  const mySwipes = db.prepare('SELECT target_id, action FROM swipes WHERE swiper_id = ?').all(userId);
  const swipedSet = new Set(mySwipes.map((s) => s.target_id));
  const passedSet = new Set(mySwipes.filter((s) => s.action === 'pass').map((s) => s.target_id));

  const matchRows = db
    .prepare('SELECT * FROM matches WHERE user_a_id = ? OR user_b_id = ?')
    .all(userId, userId);
  const matchedPartnerSet = new Set(
    matchRows.map((m) => (m.user_a_id === userId ? m.user_b_id : m.user_a_id))
  );

  // Incoming real student likes
  const incomingLikesRows = db
    .prepare(
      `SELECT swiper_id FROM swipes
       WHERE target_id = ? AND action IN ('like', 'superlike')`
    )
    .all(userId);
  const incomingRealLikeSet = new Set(incomingLikesRows.map((r) => r.swiper_id));

  const candidateRows = ENABLE_DEMO_PROFILES
    ? db.prepare('SELECT * FROM users WHERE id != ?').all(userId)
    : db.prepare('SELECT * FROM users WHERE id != ? AND is_seed = 0').all(userId);

  const candidates = candidateRows
    .map(rowToUser)
    .filter((u) => !blockedSet.has(u.id));

  const intentFilter = filters.intent || 'all';
  const schoolFilter = filters.school || 'ALL';
  const genderFilter = filters.gender || user.lookingForGender || 'all';
  const areaFilter = filters.area || 'ALL';
  const query = (filters.q || '').trim().toLowerCase();

  const discovery = candidates
    .filter((p) => !swipedSet.has(p.id) && !matchedPartnerSet.has(p.id))
    .filter((p) => {
      if (intentFilter === 'love') return p.intent === 'love' || p.intent === 'both';
      if (intentFilter === 'friends') return p.intent === 'friends' || p.intent === 'both';
      return true;
    })
    .filter((p) => (schoolFilter === 'ALL' ? true : p.schoolCode === schoolFilter))
    .filter((p) => (genderFilter === 'all' ? true : p.gender === genderFilter))
    .filter((p) => (areaFilter === 'ALL' ? true : p.area === areaFilter))
    .filter((p) => {
      if (!query) return true;
      const haystack = `${p.name} ${p.major} ${p.schoolName} ${p.area} ${p.bio} ${(p.interests || []).join(' ')}`.toLowerCase();
      return haystack.includes(query);
    })
    .map((p) => {
      const seedMeta = p.isSeed ? getSeedMetaById(p.id) : null;
      const likesMe = p.isSeed ? Boolean(seedMeta?.likesCurrentUser) : incomingRealLikeSet.has(p.id);
      return enrichProfileForViewer(user, p, likesMe);
    })
    .sort((a, b) => {
      // Prioritize real verified students slightly ahead of demo profiles, then compatibility
      if (Boolean(a.isSeed) !== Boolean(b.isSeed)) return a.isSeed ? 1 : -1;
      return b.compatibility - a.compatibility;
    });

  const likesYou = candidates
    .filter((p) => !matchedPartnerSet.has(p.id) && !passedSet.has(p.id))
    .filter((p) => {
      if (!p.isSeed) return incomingRealLikeSet.has(p.id);
      return Boolean(getSeedMetaById(p.id)?.likesCurrentUser);
    })
    .map((p) => enrichProfileForViewer(user, p, true));

  const matches = matchRows
    .map((m) => {
      const partnerId = m.user_a_id === userId ? m.user_b_id : m.user_a_id;
      if (blockedSet.has(partnerId)) return null;
      const partner = getUserById(partnerId);
      if (!partner || (!ENABLE_DEMO_PROFILES && partner.isSeed)) return null;

      const lastMsgRow = db
        .prepare('SELECT * FROM messages WHERE match_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(m.id);
      const countRow = db
        .prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN sender_id != ? AND read_at IS NULL THEN 1 ELSE 0 END) AS unread FROM messages WHERE match_id = ?')
        .get(userId, m.id);

      const lastMessage = lastMsgRow
        ? {
            id: lastMsgRow.id,
            senderId: lastMsgRow.sender_id,
            type: lastMsgRow.type,
            text: lastMsgRow.text,
            invite: safeJsonParse(lastMsgRow.invite_json, undefined),
            createdAt: lastMsgRow.created_at
          }
        : null;

      return {
        id: m.id,
        profileId: partner.id,
        createdAt: m.created_at,
        mode: m.mode || partner.intent,
        unreadCount: Number(countRow?.unread || 0),
        profile: enrichProfileForViewer(user, partner, true),
        lastMessage,
        messageCount: Number(countRow?.total || 0)
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      const ta = a.lastMessage?.createdAt || a.createdAt;
      const tb = b.lastMessage?.createdAt || b.createdAt;
      return tb - ta;
    });

  const hangoutRows = ENABLE_DEMO_PROFILES
    ? db
        .prepare(
          `SELECT h.*, u.name AS host_name, u.avatar AS host_avatar
           FROM hangouts h
           JOIN users u ON u.id = h.host_id
           ORDER BY h.created_at DESC`
        )
        .all()
    : db
        .prepare(
          `SELECT h.*, u.name AS host_name, u.avatar AS host_avatar
           FROM hangouts h
           JOIN users u ON u.id = h.host_id
           WHERE h.is_seed = 0
           ORDER BY h.created_at DESC`
        )
        .all();

  const hangouts = hangoutRows
    .filter((h) => !blockedSet.has(h.host_id))
    .map((h) => {
      const school = getSchoolByCode(h.host_school);
      const pRows = db
        .prepare('SELECT user_id FROM hangout_participants WHERE hangout_id = ?')
        .all(h.id);
      const participants = pRows.map((r) => r.user_id);
      return {
        id: h.id,
        title: h.title,
        category: h.category,
        intent: h.intent,
        spot: h.spot,
        timeText: h.time_text,
        hostId: h.host_id,
        hostName: h.host_name,
        hostSchool: h.host_school,
        hostSchoolName: school.name,
        hostSchoolColor: school.color,
        hostSchoolBg: school.bg,
        hostAvatar: h.host_avatar || '/assets/avatars/me-default.svg',
        maxSlots: h.max_slots,
        participants,
        joined: participants.includes(userId),
        isOwner: h.host_id === userId,
        currentCount: participants.length,
        description: h.description
      };
    });

  const pubStats = getPublicAuthSummary().stats;

  return {
    meta: {
      schools: UDN_SCHOOLS,
      areas: CAMPUS_AREAS,
      interests: INTEREST_OPTIONS,
      dateSpots: DANANG_DATE_SPOTS,
      icebreakers: DANANG_ICEBREAKERS
    },
    user,
    coverPhotos: getPublicCoverPhotos(12),
    discovery,
    likesYou,
    matches,
    hangouts,
    stats: {
      totalStudents: pubStats.totalStudents,
      activeNow: pubStats.activeNow,
      canRewind: passedSet.size > 0,
      unreadMessages: matches.reduce((sum, m) => sum + (m.unreadCount || 0), 0)
    }
  };
}
