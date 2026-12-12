'use strict';

/*
 * Login for the candidate entry portal.
 *
 * Accounts live in tblPortalUsers (created automatically on first start).
 * Passwords are bcrypt hashes - the plain password is never stored or logged.
 * The session is a signed cookie: no server side session store, so a restart
 * does not throw everybody out, and nothing about the user is trusted unless
 * the HMAC checks out.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const { sql, query, execute } = require('./db');

const COOKIE = 'gp_sid';
const SESSION_HOURS = parseInt(process.env.GP_SESSION_HOURS || '12', 10);
const MIN_PASSWORD = 8;
const MAX_FAILURES = 8;
const LOCK_MINUTES = 15;
const SECRET_FILE = path.join(__dirname, '.session-secret');

/* ------------------------------------------------------------------ secret */

function loadSecret() {
  if (process.env.GP_SESSION_SECRET) return Buffer.from(process.env.GP_SESSION_SECRET, 'utf8');
  try {
    const existing = fs.readFileSync(SECRET_FILE);
    if (existing.length >= 32) return existing;
  } catch (err) {
    /* first run */
  }
  const secret = crypto.randomBytes(48);
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

const SECRET = loadSecret();

/* ------------------------------------------------------------------ schema */

async function ensureSchema() {
  await execute(
    `IF OBJECT_ID('tblPortalUsers', 'U') IS NULL
     CREATE TABLE tblPortalUsers (
       USER_ID       int IDENTITY(1,1) PRIMARY KEY,
       USERNAME      nvarchar(60)  NOT NULL UNIQUE,
       FULL_NAME     nvarchar(120) NULL,
       PASSWORD_HASH nvarchar(200) NOT NULL,
       IS_ACTIVE     bit           NOT NULL DEFAULT 1,
       MUST_CHANGE   bit           NOT NULL DEFAULT 0,
       CRE_DT        datetime      NOT NULL DEFAULT getdate(),
       LAST_LOGIN    datetime      NULL
     )`,
    {}
  );
}

async function countUsers() {
  const rows = await query('SELECT COUNT(*) AS n FROM tblPortalUsers WHERE IS_ACTIVE = 1', {});
  return rows[0] ? rows[0].n : 0;
}

async function findUser(username) {
  const rows = await query(
    `SELECT USER_ID, USERNAME, FULL_NAME, PASSWORD_HASH, IS_ACTIVE, MUST_CHANGE
       FROM tblPortalUsers WHERE USERNAME = @u`,
    { u: { type: sql.NVarChar(60), value: String(username || '').trim() } }
  );
  return rows[0] || null;
}

async function listUsers() {
  return query(
    `SELECT USER_ID, USERNAME, FULL_NAME, IS_ACTIVE, CRE_DT, LAST_LOGIN
       FROM tblPortalUsers ORDER BY USERNAME`,
    {}
  );
}

function validatePassword(password) {
  const p = String(password == null ? '' : password);
  if (p.length < MIN_PASSWORD) {
    return `પાસવર્ડ ઓછામાં ઓછા ${MIN_PASSWORD} અક્ષર નો હોવો જોઈએ / password must be at least ${MIN_PASSWORD} characters`;
  }
  return null;
}

function validateUsername(username) {
  const u = String(username == null ? '' : username).trim();
  if (!/^[A-Za-z0-9._-]{3,60}$/.test(u)) {
    return 'યુઝરનેમ ૩-૬૦ અક્ષર, માત્ર a-z 0-9 . _ - / username must be 3-60 chars of a-z 0-9 . _ -';
  }
  return null;
}

async function createUser(username, password, fullName) {
  const uErr = validateUsername(username);
  if (uErr) throw new Error(uErr);
  const pErr = validatePassword(password);
  if (pErr) throw new Error(pErr);
  if (await findUser(username)) throw new Error('આ યુઝરનેમ પહેલેથી છે / that username already exists');

  const hash = await bcrypt.hash(String(password), 11);
  await execute(
    `INSERT INTO tblPortalUsers (USERNAME, FULL_NAME, PASSWORD_HASH)
     VALUES (@u, @f, @h)`,
    {
      u: { type: sql.NVarChar(60), value: String(username).trim() },
      f: { type: sql.NVarChar(120), value: String(fullName || '').trim() },
      h: { type: sql.NVarChar(200), value: hash }
    }
  );
  return findUser(username);
}

async function setPassword(username, password) {
  const pErr = validatePassword(password);
  if (pErr) throw new Error(pErr);
  const hash = await bcrypt.hash(String(password), 11);
  const rows = await execute(
    'UPDATE tblPortalUsers SET PASSWORD_HASH = @h, MUST_CHANGE = 0 WHERE USERNAME = @u',
    {
      h: { type: sql.NVarChar(200), value: hash },
      u: { type: sql.NVarChar(60), value: String(username).trim() }
    }
  );
  if (!rows) throw new Error('યુઝર મળ્યો નથી / no such user');
}

function forgetCachedUser(userId) {
  if (userId == null) activeCache.clear();
  else activeCache.delete(userId);
}

async function setActive(username, active) {
  const rows = await execute(
    'UPDATE tblPortalUsers SET IS_ACTIVE = @a WHERE USERNAME = @u',
    {
      a: { type: sql.Bit, value: active ? 1 : 0 },
      u: { type: sql.NVarChar(60), value: String(username).trim() }
    }
  );
  if (!rows) throw new Error('યુઝર મળ્યો નથી / no such user');
  forgetCachedUser();
}

/* ----------------------------------------------------------------- cookies */

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  header.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch (err) {
      out[k] = part.slice(i + 1).trim();
    }
  });
  return out;
}

const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '');

function sign(payloadText) {
  return crypto.createHmac('sha256', SECRET).update(payloadText).digest('base64').replace(/=+$/, '');
}

function makeToken(user) {
  const payload = {
    u: user.USER_ID,
    n: user.USERNAME,
    f: user.FULL_NAME || '',
    exp: Date.now() + SESSION_HOURS * 3600 * 1000
  };
  const body = b64(JSON.stringify(payload));
  return body + '.' + sign(body);
}

function readToken(token) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.lastIndexOf('.');
  if (dot < 1) return null;
  const body = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  const expected = sign(body);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64').toString('utf8'));
  } catch (err) {
    return null;
  }
  if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
  return payload;
}

/* `Secure` only when the request really came over tls, otherwise the browser
 * would drop the cookie on a plain http install */
function cookieFlags(req) {
  return req && req.secure ? '; Secure' : '';
}

function setSessionCookie(res, user, req) {
  const token = makeToken(user);
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${cookieFlags(req)}; Max-Age=${SESSION_HOURS * 3600}`
  );
}

function clearSessionCookie(res, req) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax${cookieFlags(req)}; Max-Age=0`);
}

/* -------------------------------------------------------------- throttling */

const failures = new Map(); /* key -> { count, until } */

function throttleKey(req, username) {
  return String(username || '').toLowerCase() + '|' + (req.ip || req.socket.remoteAddress || '');
}

function lockedFor(key) {
  const entry = failures.get(key);
  if (!entry) return 0;
  if (entry.until && entry.until > Date.now()) return Math.ceil((entry.until - Date.now()) / 60000);
  if (entry.until && entry.until <= Date.now()) failures.delete(key);
  return 0;
}

function noteFailure(key) {
  const entry = failures.get(key) || { count: 0, until: 0 };
  entry.count += 1;
  if (entry.count >= MAX_FAILURES) {
    entry.until = Date.now() + LOCK_MINUTES * 60 * 1000;
    entry.count = 0;
  }
  failures.set(key, entry);
}

function clearFailures(key) {
  failures.delete(key);
}

/* ------------------------------------------------------------- middleware */

/* A session cookie carries no server side state, so an account that has been
 * disabled or deleted would keep working until the cookie expired. Re-check the
 * account on each request, cached briefly so it costs one small query a minute
 * per signed in user. */
const activeCache = new Map(); /* userId -> { ok, checked } */

async function stillActive(userId) {
  const hit = activeCache.get(userId);
  if (hit && Date.now() - hit.checked < 60000) return hit.ok;
  try {
    const rows = await query('SELECT IS_ACTIVE FROM tblPortalUsers WHERE USER_ID = @id', {
      id: { type: sql.Int, value: userId }
    });
    const ok = Boolean(rows[0] && rows[0].IS_ACTIVE);
    activeCache.set(userId, { ok, checked: Date.now() });
    return ok;
  } catch (err) {
    /* database hiccup: do not throw everybody out over it */
    return true;
  }
}

/* paths that must stay reachable without a session */
const OPEN_PATHS = new Set([
  '/login',
  '/login.html',
  '/login.js',
  '/styles.css',
  '/favicon.ico',
  '/api/auth/state',
  '/api/auth/login',
  '/api/auth/setup'
]);

function requireLogin(req, res, next) {
  if (OPEN_PATHS.has(req.path)) return next();

  const refuse = () => {
    clearSessionCookie(res, req);
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'લોગીન જરૂરી છે / login required', login: true });
    }
    return res.redirect('/login');
  };

  const session = readToken(parseCookies(req)[COOKIE]);
  if (!session) return refuse();

  stillActive(session.u)
    .then((ok) => {
      if (!ok) return refuse();
      req.user = { id: session.u, username: session.n, fullName: session.f };
      next();
    })
    .catch(() => refuse());
}

module.exports = {
  COOKIE,
  MIN_PASSWORD,
  SESSION_HOURS,
  ensureSchema,
  countUsers,
  findUser,
  listUsers,
  createUser,
  setPassword,
  setActive,
  validatePassword,
  validateUsername,
  compare: (plain, hash) => bcrypt.compare(String(plain), String(hash)),
  touchLogin: (userId) =>
    execute('UPDATE tblPortalUsers SET LAST_LOGIN = getdate() WHERE USER_ID = @id', {
      id: { type: sql.Int, value: userId }
    }),
  setSessionCookie,
  clearSessionCookie,
  requireLogin,
  forgetCachedUser,
  throttleKey,
  lockedFor,
  noteFailure,
  clearFailures,
  LOCK_MINUTES
};
