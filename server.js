'use strict';

const express = require('express');
const multer = require('multer');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const config = require('./config');
const { sql, query, execute, getPool } = require('./db');
const Q = require('./queries');
const auth = require('./auth');
const tls = require('./tls');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.disable('x-powered-by');

/* ------------------------------------------------------------------ uploads */

fs.mkdirSync(config.uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.uploadDir),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const base = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-z0-9_\-]+/gi, '_')
      .slice(0, 40);
    cb(null, `${Date.now()}_${base || 'image'}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpe?g|png|bmp|webp)$/i.test(file.mimetype)) return cb(null, true);
    cb(new Error('Only jpg / png / bmp images are allowed'));
  }
});

/* ------------------------------------------------------------------ helpers */

const asInt = (v) => {
  const n = parseInt(String(v == null ? '' : v).trim(), 10);
  return isNaN(n) ? null : n;
};
const asText = (v) => (v == null ? '' : String(v).trim());
const cleanCpid = (v) => asText(v).split('|')[0];

function wrap(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((err) => {
      console.error('[api] %s %s ->', req.method, req.originalUrl, err.message);
      if (!res.headersSent) {
        res.status(500).json({ error: err.message || 'Unexpected server error' });
      }
    });
  };
}

function decodeSymbol(base64) {
  const s = asText(base64);
  if (!s) return null;
  const marker = s.indexOf('base64,');
  const clean = (marker >= 0 ? s.slice(marker + 7) : s).replace(/\s+/g, '');
  try {
    const buf = Buffer.from(clean, 'base64');
    return buf.length ? buf : null;
  } catch (err) {
    return null;
  }
}

function fileExists(p) {
  try {
    return Boolean(p) && fs.statSync(p).isFile();
  } catch (err) {
    return false;
  }
}

/* 29 of the tblSymbols rows point at a png that is not on this disk - write it
 * back out of the table so the Crystal report can still resolve the path. */
function materialiseSymbolFile(symbolPath, bytes) {
  if (!symbolPath || !bytes) return { path: symbolPath, onDisk: fileExists(symbolPath) };
  if (fileExists(symbolPath)) return { path: symbolPath, onDisk: true };
  try {
    fs.mkdirSync(path.dirname(symbolPath), { recursive: true });
    fs.writeFileSync(symbolPath, bytes);
    return { path: symbolPath, onDisk: true, restored: true };
  } catch (err) {
    return { path: symbolPath, onDisk: false, error: err.message };
  }
}

async function loadSymbol(symbolId) {
  const id = asInt(symbolId);
  if (id === null || id <= 0) return null;
  const rows = await query(
    'SELECT SYMBOL_ID, SYMBOL_NAME, SYMBOL_IMAGE_PATH, SYMBOL FROM tblSymbols WHERE SYMBOL_ID = @id',
    { id: { type: sql.Int, value: id } }
  );
  if (!rows.length) return null;
  const row = rows[0];
  return {
    id: row.SYMBOL_ID,
    name: asText(row.SYMBOL_NAME),
    path: asText(row.SYMBOL_IMAGE_PATH),
    bytes: decodeSymbol(row.SYMBOL)
  };
}

function readLocalImage(p) {
  try {
    let target = p;
    if (!fileExists(target) && p) {
      const fileName = path.basename(p);
      const inSymbols = path.join(__dirname, 'symbols', fileName);
      const inUploads = path.join(config.uploadDir, fileName);
      if (fileExists(inSymbols)) target = inSymbols;
      else if (fileExists(inUploads)) target = inUploads;
    }
    if (!fileExists(target)) return null;
    const stat = fs.statSync(target);
    if (stat.size > 8 * 1024 * 1024) return null;
    return fs.readFileSync(target);
  } catch (err) {
    return null;
  }
}


/* --------------------------------------------------------------------- auth */

/* the first start of a brand new install has no accounts yet: the login page
 * then offers to create the first one, and only while that is still true */
async function setupOpen() {
  try {
    return (await auth.countUsers()) === 0;
  } catch (err) {
    return false;
  }
}

app.get(
  '/api/auth/state',
  wrap(async (req, res) => {
    const token = req.headers.cookie || '';
    res.json({
      needsSetup: await setupOpen(),
      signedIn: /gp_sid=/.test(token) && Boolean(req.user),
      minPassword: auth.MIN_PASSWORD
    });
  })
);

app.post(
  '/api/auth/setup',
  wrap(async (req, res) => {
    if (!(await setupOpen())) {
      return res.status(403).json({ error: 'પહેલો યુઝર બની ચૂક્યો છે / the first account already exists' });
    }
    const { username, password, fullName } = req.body || {};
    try {
      const user = await auth.createUser(username, password, fullName);
      auth.setSessionCookie(res, user, req);
      await auth.touchLogin(user.USER_ID);
      console.log('[auth] first account created: %s', user.USERNAME);
      res.json({ ok: true, user: { username: user.USERNAME, fullName: user.FULL_NAME } });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  })
);

app.post(
  '/api/auth/login',
  wrap(async (req, res) => {
    const username = String((req.body || {}).username || '').trim();
    const password = String((req.body || {}).password || '');
    const key = auth.throttleKey(req, username);

    const wait = auth.lockedFor(key);
    if (wait) {
      return res.status(429).json({
        error: `બહુ પ્રયત્ન થયા, ${wait} મિનિટ પછી ફરી પ્રયત્ન કરો / too many attempts, try again in ${wait} min`
      });
    }

    const user = username ? await auth.findUser(username) : null;
    const ok = user && user.IS_ACTIVE && (await auth.compare(password, user.PASSWORD_HASH));
    if (!ok) {
      auth.noteFailure(key);
      console.warn('[auth] failed sign in for "%s" from %s', username, req.ip);
      /* the same message either way, so the form cannot be used to find out
       * which usernames exist */
      return res.status(401).json({ error: 'યુઝરનેમ અથવા પાસવર્ડ ખોટો છે / wrong username or password' });
    }

    auth.clearFailures(key);
    auth.setSessionCookie(res, user, req);
    await auth.touchLogin(user.USER_ID);
    console.log('[auth] %s signed in from %s', user.USERNAME, req.ip);
    res.json({ ok: true, user: { username: user.USERNAME, fullName: user.FULL_NAME } });
  })
);

app.post('/api/auth/logout', (req, res) => {
  auth.clearSessionCookie(res, req);
  res.json({ ok: true });
});

app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')));

/* everything below this line needs a session */
app.use(auth.requireLogin);

app.get('/api/auth/me', (req, res) => res.json({ user: req.user }));

/* ------------------------------------------------------------------- master */

app.get(
  '/api/meta',
  wrap(async (req, res) => {
    let dbOk = true;
    let dbError = '';
    let symbolCount = 0;
    try {
      await getPool();
      const rows = await query('SELECT COUNT(*) AS n FROM tblSymbols', {});
      symbolCount = rows[0] ? rows[0].n : 0;
    } catch (err) {
      dbOk = false;
      dbError = err.message;
    }
    res.json({
      dbOk,
      dbError,
      server: config.sql.server,
      database: config.sql.database,
      districts: config.validDistricts,
      slipImagePath: config.slipImagePath,
      symbolCount,
      uploadDir: config.uploadDir
    });
  })
);

app.get(
  '/api/districts',
  wrap(async (req, res) => {
    const rows = await query(
      `SELECT DISTINCT DIST_NO, MAX(DIST_NAME) AS DIST_NAME
         FROM [dbo].[tblVoters]
        WHERE DIST_NO IS NOT NULL
        GROUP BY DIST_NO
        ORDER BY DIST_NO`
    );
    res.json(
      rows.map((r) => ({
        value: String(r.DIST_NO),
        label: `${r.DIST_NO} - ${asText(r.DIST_NAME)}`
      }))
    );
  })
);

app.get(
  '/api/talukas',
  wrap(async (req, res) => {
    const dist = asInt(req.query.dist);
    if (dist === null) return res.json([]);
    const rows = await query(
      `SELECT DISTINCT GTALUKA_NAME
         FROM [dbo].[tblVoters]
        WHERE DIST_NO = @dist AND GTALUKA_NAME IS NOT NULL AND LTRIM(RTRIM(GTALUKA_NAME)) <> ''
        ORDER BY GTALUKA_NAME`,
      { dist: { type: sql.Int, value: dist } }
    );
    res.json(
      rows.map((r) => ({
        value: asText(r.GTALUKA_NAME),
        label: asText(r.GTALUKA_NAME)
      }))
    );
  })
);

app.get(
  '/api/villages',
  wrap(async (req, res) => {
    const dist = asInt(req.query.dist);
    const taluka = asText(req.query.taluka);
    if (dist === null || !taluka) return res.json([]);
    const rows = await query(
      `SELECT DISTINCT
              CPID + '|' + ISNULL(NULLIF(LTRIM(RTRIM(ROLL_TYPE)), ''), 'GP') AS VAL,
              CPNAME AS LABEL
         FROM [dbo].[tblVoters]
        WHERE DIST_NO = @dist
          AND GTALUKA_NAME = @taluka
          AND CPID IS NOT NULL
        ORDER BY LABEL`,
      {
        dist: { type: sql.Int, value: dist },
        taluka: { type: sql.NVarChar(100), value: taluka }
      }
    );
    res.json(rows.map((r) => ({ value: asText(r.VAL), label: asText(r.LABEL) })));
  })
);

app.get(
  '/api/wards',
  wrap(async (req, res) => {
    const raw = asText(req.query.cpid);
    if (!raw) return res.json({ totalVoters: 0, wards: [] });
    const [cpid, rollType] = raw.split('|');
    const rollClause = rollType === 'NP' ? "AND ROLL_TYPE = 'NP'" : "AND ISNULL(ROLL_TYPE, 'GP') <> 'NP'";

    const wards = await query(
      `SELECT WARD_NO,
              COUNT(*) AS TOTAL,
              MAX(ISNULL(NULLIF(WARD_NAME, '-'), '')) AS WARD_NAME
         FROM [dbo].[tblVoters]
        WHERE CPID = @cpid ${rollClause} AND STATUSTYPE <> 'D' AND WARD_NO IS NOT NULL
        GROUP BY WARD_NO
        ORDER BY WARD_NO`,
      { cpid: { type: sql.NVarChar(32), value: cpid } }
    );
    const total = await query(
      `SELECT COUNT(*) AS TOTAL
         FROM [dbo].[tblVoters]
        WHERE CPID = @cpid ${rollClause} AND STATUSTYPE <> 'D'`,
      { cpid: { type: sql.NVarChar(32), value: cpid } }
    );
    const village = await query(
      `SELECT TOP 1 CPNAME, GTALUKA_NAME, DIST_NAME, ADDRESS1
         FROM [dbo].[tblVoters]
        WHERE CPID = @cpid ${rollClause}`,
      { cpid: { type: sql.NVarChar(32), value: cpid } }
    );

    res.json({
      totalVoters: total[0] ? total[0].TOTAL : 0,
      village: village[0]
        ? {
            name: asText(village[0].CPNAME),
            taluka: asText(village[0].GTALUKA_NAME),
            district: asText(village[0].DIST_NAME),
            booth: asText(village[0].ADDRESS1)
          }
        : null,
      wards: wards.map((r) => ({
        ward: r.WARD_NO,
        name: asText(r.WARD_NAME) || `વોર્ડ-${r.WARD_NO}`,
        voters: r.TOTAL
      }))
    });
  })
); 

/* ------------------------------------------------------------------ symbols */

app.get(
  '/api/symbols',
  wrap(async (req, res) => {
    const rows = await query(
      `SELECT SYMBOL_ID, SYMBOL_NAME, SYMBOL_IMAGE_PATH,
              CASE WHEN SYMBOL IS NULL OR LEN(SYMBOL) = 0 THEN 0 ELSE 1 END AS HAS_IMAGE
         FROM tblSymbols
        ORDER BY SYMBOL_NAME`,
      {}
    );
    res.json(
      rows.map((r) => ({
        id: r.SYMBOL_ID,
        name: asText(r.SYMBOL_NAME),
        path: asText(r.SYMBOL_IMAGE_PATH),
        hasImage: Boolean(r.HAS_IMAGE)
      }))
    );
  })
);

app.get(
  '/api/symbols/:id/image',
  wrap(async (req, res) => {
    const symbol = await loadSymbol(req.params.id);
    const bytes = symbol && (symbol.bytes || readLocalImage(symbol.path));
    if (!bytes) return res.status(404).send('symbol image not found');
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(bytes);
  })
);

/* ----------------------------------------------------------- saved records */

function mapRecord(r) {
  return {
    cpid: asText(r.CPID),
    sarpanchSl: r.SARPANCH_SL,
    sarpanchName: asText(r.SARPANCH_NAME),
    sarpanchPhotoPath: asText(r.SARPANCH_PHOTO_PATH),
    spSymbolName: asText(r.SP_SYMBOL_NAME),
    spSymbolPath: asText(r.SP_SYMBOL_PATH),
    designPath: asText(r.SP_DESIGN_PATH),
    mobile: asText(r.Mobile),
    wardNo: r.WARD_NO,
    memberNo: r.MEMBER_NO,
    memberName: asText(r.MEMBER_NAME),
    memberPhotoPath: asText(r.MEMBER_PHOTO_PATH),
    memberSymbolName: asText(r.MEMBER_SYMBOL_NAME),
    memberSymbolPath: asText(r.MEMBER_SYMBOL_PATH),
    boothName: asText(r.BOOTHNAME),
    createdOn: r.CRE_USR_DT
  };
}

/* the sarpanch block is shared by every member of the same serial number -
 * same behaviour as txtSarpanchNo_Leave in the desktop form */
// GET Sarpanch from existing tblSPUmedwar
// GET Sarpanch from existing tblSPUmedwar
app.get(
  '/api/sarpanch',
  wrap(async (req, res) => {
    const cpid = cleanCpid(req.query.cpid);
    const sl = asInt(req.query.sl) || 1;
    if (!cpid) return res.json({ found: false });

    const rows = await query(
      `SELECT TOP 1 *
         FROM [dbo].[tblSPUmedwar]
        WHERE CPID = @cpid
          AND SARPANCH_SL = @sl
        ORDER BY WARD_NO ASC, MEMBER_NO ASC`,
      {
        cpid: { type: sql.NVarChar(32), value: cpid },
        sl: { type: sql.Int, value: sl }
      }
    );

    if (!rows.length) return res.json({ found: false });
    const r = rows[0];
    res.json({
      found: true,
      sarpanchSl: r.SARPANCH_SL,
      sarpanchName: asText(r.SARPANCH_NAME),
      spSymbolName: asText(r.SP_SYMBOL_NAME),
      spSymbolPath: asText(r.SP_SYMBOL_PATH),
      spPhotoPath: asText(r.SARPANCH_PHOTO_PATH),
      sarpanchPhotoPath: asText(r.SARPANCH_PHOTO_PATH),
      designPath: asText(r.SP_DESIGN_PATH),
      mobile: asText(r.Mobile),
      boothName: asText(r.BOOTHNAME)
    });
  })
);

// GET Saved Members from existing tblSPUmedwar (Step 4)
app.get(
  '/api/members',
  wrap(async (req, res) => {
    const cpid = cleanCpid(req.query.cpid);
    const sl = asInt(req.query.sl) || 1;
    if (!cpid) return res.json([]);

    const rows = await query(
      `SELECT *
         FROM [dbo].[tblSPUmedwar]
        WHERE CPID = @cpid
          AND SARPANCH_SL = @sl
          AND MEMBER_NO > 0
        ORDER BY WARD_NO ASC, MEMBER_NO ASC`,
      {
        cpid: { type: sql.NVarChar(32), value: cpid },
        sl: { type: sql.Int, value: sl }
      }
    );

    res.json(rows.map(mapRecord));
  })
);

app.get(
  '/api/dashboard',
  wrap(async (req, res) => {
    const cpid = cleanCpid(req.query.cpid);
    const whereCpid = cpid ? 'WHERE CPID = @cpid' : '';
    const params = cpid ? { cpid: { type: sql.NVarChar(32), value: cpid } } : {};

    const [stats] = await query(
      `SELECT
         COUNT(*) AS totalEntries,
         COUNT(DISTINCT CPID) AS totalVillages,
         COUNT(DISTINCT CONCAT(CPID, '-', SARPANCH_SL)) AS totalSarpanch,
         COUNT(DISTINCT WARD_NO) AS totalWards
       FROM tblSPUmedwar
       ${whereCpid}`,
      params
    );

    const voterWhere = cpid
      ? "WHERE CPID = @cpid AND STATUSTYPE <> 'D'"
      : "WHERE STATUSTYPE <> 'D'";
    const [voterStats] = await query(
      `SELECT COUNT(*) AS totalVoters FROM tblVoters ${voterWhere}`,
      params
    );

    const recent = await query(
      `SELECT TOP 15
              u.CPID, g.CP_NAME AS VILLAGE_NAME, u.SARPANCH_SL, u.SARPANCH_NAME,
              u.WARD_NO, u.MEMBER_NO, u.MEMBER_NAME, u.Mobile,
              u.SP_SYMBOL_NAME, u.MEMBER_SYMBOL_NAME, u.CRE_USR_DT
         FROM tblSPUmedwar u
         LEFT JOIN mstGPList g ON g.CPID = u.CPID
         ${cpid ? 'WHERE u.CPID = @cpid' : ''}
        ORDER BY u.CRE_USR_DT DESC`,
      params
    );

    res.json({
      totalEntries: stats ? stats.totalEntries : 0,
      totalVillages: stats ? stats.totalVillages : 0,
      totalSarpanch: stats ? stats.totalSarpanch : 0,
      totalWards: stats ? stats.totalWards : 0,
      totalVoters: voterStats ? voterStats.totalVoters : 0,
      recent: recent.map((r) => ({
        cpid: asText(r.CPID),
        villageName: asText(r.VILLAGE_NAME),
        sarpanchSl: r.SARPANCH_SL,
        sarpanchName: asText(r.SARPANCH_NAME),
        wardNo: r.WARD_NO,
        memberNo: r.MEMBER_NO,
        memberName: asText(r.MEMBER_NAME),
        mobile: asText(r.Mobile),
        spSymbolName: asText(r.SP_SYMBOL_NAME),
        memberSymbolName: asText(r.MEMBER_SYMBOL_NAME),
        createdOn: r.CRE_USR_DT
      }))
    });
  })
);

app.get('/api/search', wrap(async (req, res) => {
  const q = asText(req.query.q);
  if (q.length < 2) return res.json([]);
  const rows = await query(
    `SELECT TOP 50
            DIST_NO, GTALUKA_NAME, CPID, CPNAME, ROLL_TYPE,
            WARD_NO, NEWSLNO, F_NAME, M_NAME, SURNAME, IDCARD_NO, ADDRESS1
       FROM [dbo].[tblVoters]
      WHERE STATUSTYPE <> 'D'
        AND (F_NAME LIKE @q OR M_NAME LIKE @q OR IDCARD_NO LIKE @q OR CPID LIKE @q)`,
    { q: { type: sql.NVarChar(100), value: `%${q}%` } }
  );
  res.json(
    rows.map((r) => ({
      distNo: r.DIST_NO,
      talukaCode: asText(r.GTALUKA_NAME),
      cpid: `${asText(r.CPID)}|${asText(r.ROLL_TYPE) || 'GP'}`,
      villageName: asText(r.CPNAME),
      talukaName: asText(r.GTALUKA_NAME),
      wardNo: r.WARD_NO,
      memberNo: r.NEWSLNO,
      memberName: [asText(r.F_NAME), asText(r.SURNAME)].filter(Boolean).join(' '),
      sarpanchSl: 1,
      sarpanchName: asText(r.IDCARD_NO),
      mobile: '',
      memberSymbolName: asText(r.ADDRESS1)
    }))
  );
}));

app.get(
  '/api/voters',
  wrap(async (req, res) => {
    const raw = asText(req.query.cpid);
    const ward = asInt(req.query.ward);
    if (!raw) return res.json([]);
    const [cpid, rollType] = raw.split('|');

    const rollClause = rollType === 'NP' ? "AND ROLL_TYPE = 'NP'" : "AND ISNULL(ROLL_TYPE, 'GP') <> 'NP'";
    const where =
      ward !== null
        ? `WHERE CPID = @cpid ${rollClause} AND WARD_NO = @ward AND STATUSTYPE <> 'D'`
        : `WHERE CPID = @cpid ${rollClause} AND STATUSTYPE <> 'D'`;

    const rows = await query(
      `SELECT
              NEWSLNO, SLNOINPART, WARD_NO, WARD_PART_NO,
              IDCARD_NO, F_NAME, M_NAME, SURNAME,
              HOUSE_NO, ENG_HOUSE_NO, AGE, SEX, ADDRESS1, CPNAME
         FROM tblVoters
        ${where}
        ORDER BY WARD_NO ASC, NEWSLNO ASC`,
      {
        cpid: { type: sql.NVarChar(32), value: cpid },
        ward: { type: sql.Int, value: ward }
      }
    );

    res.json(
      rows.map((r, i) => {
        const voterName = [asText(r.F_NAME), asText(r.SURNAME)].filter(Boolean).join(' ');
        const rawSex = asText(r.SEX).toUpperCase();
        const gender =
          rawSex === 'F' ? 'સ્ત્રી' : rawSex === 'M' ? 'પુરુષ' : rawSex || 'સ્ત્રી';

        return {
          slNo: r.NEWSLNO || r.SLNOINPART || i + 1,
          wardNo: r.WARD_NO || r.WARD_PART_NO || '1',
          epicNo: asText(r.IDCARD_NO),
          name: voterName,
          relName: asText(r.M_NAME),
          houseNo: asText(r.HOUSE_NO || r.ENG_HOUSE_NO || '00'),
          age: r.AGE || '',
          gender,
          booth: asText(r.ADDRESS1)
        };
      })
    );
  })
);

// =========================================================================
// High-Speed Client-Side Search Index for 70,000+ Voters
// =========================================================================
let voterSearchIndex = {
  epicMap: new Map(),      // Exact EPIC No -> voter index (O(1))
  slMap: new Map(),        // Exact Serial No -> array of voter indices (O(1))
  wardMap: new Map(),      // Ward No -> array of voter indices (O(1))
  prefixMap: new Map(),    // 2-char token prefix -> Set of voter indices
  haystack: []             // Pre-normalized single search string per voter
};

function buildVoterSearchIndex(voters) {
  const epicMap = new Map();
  const slMap = new Map();
  const wardMap = new Map();
  const prefixMap = new Map();
  const haystack = new Array(voters.length);

  for (let i = 0; i < voters.length; i++) {
    const v = voters[i];

    // 1. O(1) Exact EPIC Lookup
    const epic = (v.epicNo || '').trim().toUpperCase();
    if (epic) epicMap.set(epic, i);

    // 2. O(1) Serial No Lookup
    const sl = String(v.slNo || '').trim();
    if (sl) {
      if (!slMap.has(sl)) slMap.set(sl, []);
      slMap.get(sl).push(i);
    }

    // 3. O(1) Ward Filter Lookup
    const ward = String(v.wardNo || '').trim();
    if (ward) {
      if (!wardMap.has(ward)) wardMap.set(ward, []);
      wardMap.get(ward).push(i);
    }

    // 4. Pre-normalized combined string (computed ONCE, never on keystroke)
    const fullText = `${v.name || ''} ${v.relName || ''} ${epic} ${v.houseNo || ''}`
      .toLowerCase()
      .trim();
    haystack[i] = fullText;

    // 5. Inverted 2-character prefix buckets for instant partial matching
    const tokens = fullText.split(/\s+/);
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (tok.length >= 2) {
        const prefix = tok.slice(0, 2);
        let bucket = prefixMap.get(prefix);
        if (!bucket) {
          bucket = new Set();
          prefixMap.set(prefix, bucket);
        }
        bucket.add(i);
      }
    }
  }

  voterSearchIndex = { epicMap, slMap, wardMap, prefixMap, haystack };
}

function searchVotersFast(voters, rawQuery, wardFilter = '') {
  const q = (rawQuery || '').trim().toLowerCase();

  // Base pool: O(1) ward slice if ward is selected, otherwise all voters
  let candidateIndices = null;
  if (wardFilter && voterSearchIndex.wardMap.has(wardFilter)) {
    candidateIndices = voterSearchIndex.wardMap.get(wardFilter);
  }

  if (!q) {
    return candidateIndices ? candidateIndices.map((idx) => voters[idx]) : voters;
  }

  // Fast Path 1: Exact EPIC match (O(1))
  const upperQ = q.toUpperCase();
  if (voterSearchIndex.epicMap.has(upperQ)) {
    const idx = voterSearchIndex.epicMap.get(upperQ);
    if (!wardFilter || String(voters[idx].wardNo) === wardFilter) {
      return [voters[idx]];
    }
  }

  // Fast Path 2: Pure number -> check exact Serial No first (O(1))
  if (/^\d+$/.test(q) && voterSearchIndex.slMap.has(q)) {
    const matches = voterSearchIndex.slMap
      .get(q)
      .filter((idx) => !wardFilter || String(voters[idx].wardNo) === wardFilter)
      .map((idx) => voters[idx]);
    if (matches.length) return matches;
  }

  // Fast Path 3: Multi-word token intersection via 2-char Prefix Buckets
  const terms = q.split(/\s+/).filter(Boolean);
  let pool = candidateIndices;

  for (const term of terms) {
    if (term.length >= 2) {
      const bucket = voterSearchIndex.prefixMap.get(term.slice(0, 2));
      if (!bucket) return []; // Zero matches immediately!
      if (!pool) {
        pool = Array.from(bucket);
      } else {
        pool = pool.filter((idx) => bucket.has(idx));
      }
    }
  }

  // Final verification on the tiny narrowed candidate pool
  const results = [];
  if (pool) {
    for (let i = 0; i < pool.length; i++) {
      const idx = pool[i];
      const text = voterSearchIndex.haystack[idx];
      let allMatch = true;
      for (let t = 0; t < terms.length; t++) {
        if (!text.includes(terms[t])) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) results.push(voters[idx]);
    }
  } else {
    // Fallback for single-character queries (e.g., "અ" or "a")
    for (let i = 0; i < voters.length; i++) {
      if (voterSearchIndex.haystack[i].includes(q)) results.push(voters[i]);
    }
  }

  return results;
}

app.get(
  '/api/member',
  wrap(async (req, res) => {
    const cpid = cleanCpid(req.query.cpid);
    const sl = asInt(req.query.sl);
    const ward = asInt(req.query.ward);
    const member = asInt(req.query.member);
    if (!cpid || sl === null || ward === null || member === null) return res.json({ found: false });
    const rows = await query(
      `SELECT * FROM tblSPUmedwar
        WHERE CPID = @cpid AND SARPANCH_SL = @sl AND WARD_NO = @ward AND MEMBER_NO = @member`,
      {
        cpid: { type: sql.NVarChar(32), value: cpid },
        sl: { type: sql.Int, value: sl },
        ward: { type: sql.Int, value: ward },
        member: { type: sql.Int, value: member }
      }
    );
    if (!rows.length) return res.json({ found: false });
    res.json({ found: true, record: mapRecord(rows[0]) });
  })
);

/* --------------------------------------------------------------------- save */

app.post(
  '/api/candidate',
  wrap(async (req, res) => {
    const b = req.body || {};
    const cpid = cleanCpid(b.cpid);
    const sarpanchSl = asInt(b.sarpanchSl);
    const wardNo = asInt(b.wardNo);
    const memberNo = asInt(b.memberNo);

    const problems = [];
    if (!cpid) problems.push('ગામ પસંદ કરો / select the village');
    if (sarpanchSl === null) problems.push('સરપંચ ક્રમ નંબર આંકડા માં ભરો / sarpanch serial must be a number');
    if (wardNo === null) problems.push('વોર્ડ પસંદ કરો / select the ward');
    if (memberNo === null) problems.push('સભ્ય ક્રમ નંબર આંકડા માં ભરો / member serial must be a number');
    if (problems.length) return res.status(400).json({ error: problems.join('\n'), problems });

    /* resolve both symbols: a row from tblSymbols, or a path typed / uploaded */
    const notes = [];
    const spSymbol = await loadSymbol(b.spSymbolId);
    const memberSymbol = await loadSymbol(b.memberSymbolId);

    let spSymbolPath = asText(b.spSymbolPath);
    let spSymbolName = asText(b.spSymbolName);
    let spSymbolBytes = null;
    if (spSymbol) {
      spSymbolPath = spSymbol.path || spSymbolPath;
      spSymbolName = spSymbolName || spSymbol.name;
      spSymbolBytes = spSymbol.bytes;
      const mat = materialiseSymbolFile(spSymbol.path, spSymbol.bytes);
      if (mat.restored) notes.push(`સરપંચ નિશાન ની ફાઈલ બનાવી : ${mat.path}`);
      else if (!mat.onDisk) notes.push(`સરપંચ નિશાન ની ફાઈલ મળી નથી : ${spSymbolPath}`);
    } else if (spSymbolPath) {
      spSymbolBytes = readLocalImage(spSymbolPath);
    }

    let memberSymbolPath = asText(b.memberSymbolPath);
    let memberSymbolName = asText(b.memberSymbolName);
    let memberSymbolBytes = null;
    if (memberSymbol) {
      memberSymbolPath = memberSymbol.path || memberSymbolPath;
      memberSymbolName = memberSymbolName || memberSymbol.name;
      memberSymbolBytes = memberSymbol.bytes;
      const mat = materialiseSymbolFile(memberSymbol.path, memberSymbol.bytes);
      if (mat.restored) notes.push(`સભ્ય નિશાન ની ફાઈલ બનાવી : ${mat.path}`);
      else if (!mat.onDisk) notes.push(`સભ્ય નિશાન ની ફાઈલ મળી નથી : ${memberSymbolPath}`);
    } else if (memberSymbolPath) {
      memberSymbolBytes = readLocalImage(memberSymbolPath);
    }

    const sarpanchPhotoPath = asText(b.sarpanchPhotoPath);
    const memberPhotoPath = asText(b.memberPhotoPath);
    const sarpanchPhotoBytes = readLocalImage(sarpanchPhotoPath);
    const memberPhotoBytes = readLocalImage(memberPhotoPath);

    const params = {
      cpid: { type: sql.NVarChar(32), value: cpid },
      sl: { type: sql.Int, value: sarpanchSl },
      ward: { type: sql.Int, value: wardNo },
      member: { type: sql.Int, value: memberNo },
      sarpanchName: { type: sql.NVarChar(300), value: asText(b.sarpanchName) },
      mobile: { type: sql.NVarChar(50), value: asText(b.mobile) },
      boothName: { type: sql.NVarChar(300), value: asText(b.boothName) },
      designPath: { type: sql.NVarChar(500), value: asText(b.designPath) },
      sarpanchPhotoPath: { type: sql.NVarChar(500), value: sarpanchPhotoPath },
      spSymbolPath: { type: sql.NVarChar(500), value: spSymbolPath },
      spSymbolName: { type: sql.NVarChar(200), value: spSymbolName },
      memberName: { type: sql.NVarChar(300), value: asText(b.memberName) },
      memberPhotoPath: { type: sql.NVarChar(500), value: memberPhotoPath },
      memberSymbolPath: { type: sql.NVarChar(500), value: memberSymbolPath },
      memberSymbolName: { type: sql.NVarChar(200), value: memberSymbolName },
      spPhoto: { type: sql.VarBinary(sql.MAX), value: sarpanchPhotoBytes },
      spSymbolImg: { type: sql.VarBinary(sql.MAX), value: spSymbolBytes },
      memberPhoto: { type: sql.VarBinary(sql.MAX), value: memberPhotoBytes },
      memberSymbolImg: { type: sql.VarBinary(sql.MAX), value: memberSymbolBytes }
    };

    const existing = await query(
      `SELECT 1 AS found
         FROM [dbo].[tblSPUmedwar]
        WHERE CPID = @cpid AND WARD_NO = @ward AND MEMBER_NO = @member`,
      {
        cpid: params.cpid,
        ward: params.ward,
        member: params.member
      }
    );
    /* the image columns are only touched when we actually have the bytes, so a
     * photo that lives on another machine is never wiped by a web edit */
    const imageSet = [];
    if (sarpanchPhotoBytes) imageSet.push('SARPANCH_PHOTO = @spPhoto');
    if (spSymbolBytes) imageSet.push('SP_SYMBOL = @spSymbolImg');
    if (memberPhotoBytes) imageSet.push('MEMBER_PHOTO = @memberPhoto');
    if (memberSymbolBytes) imageSet.push('MEMBER_SYMBOL = @memberSymbolImg');

    let rows;
    if (existing.length === 0) {
      rows = await execute(Q.INSERT_CANDIDATE, params);
    } else {
      await execute(
        `UPDATE [dbo].[tblSPUmedwar]
            SET SARPANCH_SL = @sl
          WHERE CPID = @cpid AND WARD_NO = @ward AND MEMBER_NO = @member`,
        params
      );
      rows = await execute(Q.updateCandidate(imageSet), params);
    }

    if (!rows) return res.status(500).json({ error: 'કોઈ રેકોર્ડ સેવ થયો નથી / nothing was saved' });
    res.json({
      ok: true,
      mode: existing.length === 0 ? 'insert' : 'update',
      rows,
      notes
    });
  })
);

/* keeps the whole sarpanch block in step across every member of one serial */
app.post(
  '/api/sarpanch/apply-to-all',
  wrap(async (req, res) => {
    const b = req.body || {};
    const cpid = cleanCpid(b.cpid);
    const sl = asInt(b.sarpanchSl);
    if (!cpid || sl === null) return res.status(400).json({ error: 'cpid and sarpanchSl are required' });
    const spSymbol = await loadSymbol(b.spSymbolId);
    const rows = await execute(Q.UPDATE_SARPANCH_BLOCK, {
        cpid: { type: sql.NVarChar(32), value: cpid },
        sl: { type: sql.Int, value: sl },
        sarpanchName: { type: sql.NVarChar(300), value: asText(b.sarpanchName) },
        designPath: { type: sql.NVarChar(500), value: asText(b.designPath) },
        sarpanchPhotoPath: { type: sql.NVarChar(500), value: asText(b.sarpanchPhotoPath) },
        spSymbolPath: { type: sql.NVarChar(500), value: spSymbol ? spSymbol.path : asText(b.spSymbolPath) },
        spSymbolName: { type: sql.NVarChar(200), value: asText(b.spSymbolName) || (spSymbol ? spSymbol.name : '') },
        mobile: { type: sql.NVarChar(50), value: asText(b.mobile) },
        boothName: { type: sql.NVarChar(300), value: asText(b.boothName) }
      }
    );
    res.json({ ok: true, rows });
  })
);

/* ------------------------------------------------------------------- upload */

app.post(
  '/api/upload',
  (req, res, next) =>
    upload.single('file')(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.message });
      next();
    }),
  wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'no file received' });
    res.json({
      ok: true,
      path: req.file.path,
      url: '/uploads/' + encodeURIComponent(req.file.filename),
      size: req.file.size,
      name: req.file.originalname
    });
  })
);

/* local image (an uploaded file, a symbol folder png, the slip design) so the
 * browser can preview a path that only exists on the server's disk */
app.get(
  '/api/local-image',
  wrap(async (req, res) => {
    const bytes = readLocalImage(asText(req.query.path));
    if (!bytes) return res.status(404).send('not found');
    res.set('Cache-Control', 'no-cache');
    res.type(path.extname(asText(req.query.path)).replace('.', '') || 'png');
    res.send(bytes);
  })
);

/* --------------------------------------------------------------------- site */

app.use('/uploads', express.static(config.uploadDir, { maxAge: '1h' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use((req, res) => res.status(404).json({ error: 'not found' }));

auth
  .ensureSchema()
  .then(async () => {
    const n = await auth.countUsers();
    console.log('  accounts  : %d active%s', n, n === 0 ? ' - open http://localhost:' + config.port + '/login to create the first one' : '');
  })
  .catch((err) => console.warn('  !! could not prepare tblPortalUsers: %s', err.message));

function announce(scheme, port) {
  console.log('Candidate entry portal  %s://localhost:%d', scheme, port);
  console.log('  database  : %s / %s', config.sql.server, config.sql.database);
  console.log('  districts : %s', config.validDistricts.join(', '));
  console.log('  uploads   : %s', config.uploadDir);
  if (!config.hasConnectionString) {
    console.warn('  !! no connection string found in %s', config.appConfigPath);
  }
}

let credentials = null;
try {
  credentials = tls.ensureCert();
} catch (err) {
  console.warn('  !! could not prepare the certificate: %s', err.message);
}

if (credentials) {
  https.createServer({ key: credentials.key, cert: credentials.cert }, app).listen(
    config.httpsPort,
    '0.0.0.0',
    () => {
      announce('https', config.httpsPort);
      console.log('  cert      : %s%s', tls.CRT_FILE, credentials.generated ? '  (just created)' : '');
      if (credentials.generated && credentials.ips) {
        console.log('  valid for : %s', credentials.names.concat(credentials.ips).join(', '));
      }
    }
  );

  /* the old plain http port keeps working, but only to send browsers to https
   * so a password is never typed into an unencrypted page */
  http
    .createServer((req, res) => {
      const host = String(req.headers.host || 'localhost').split(':')[0];

      /* the certificate itself is served over plain http, so a phone can
       * download and trust it before it is able to open the https site.
       * A certificate is public by design - only the key is secret. */
      if (req.url === '/portal.crt' || req.url === '/cert') {
        try {
          const pem = fs.readFileSync(tls.CRT_FILE);
          res.writeHead(200, {
            'Content-Type': 'application/x-x509-ca-cert',
            'Content-Disposition': 'attachment; filename="portal.crt"',
            'Content-Length': pem.length
          });
          return res.end(pem);
        } catch (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('certificate not found');
        }
      }

      res.writeHead(301, { Location: `https://${host}:${config.httpsPort}${req.url}` });
      res.end();
    })
    .listen(config.port, '0.0.0.0', () => {
      console.log('  http://localhost:%d redirects to https', config.port);
      console.log('  certificate for phones: http://<this-pc>:%d/portal.crt', config.port);
    });
} else {
  app.listen(config.port, '0.0.0.0', () => {
    announce('http', config.port);
    console.warn('  !! https is off - the password crosses the network in the clear');
  });
 }
