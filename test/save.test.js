'use strict';

/*
 * Runs the portal's real INSERT / UPDATE statements against the live schema
 * inside a transaction that is always rolled back, so nothing is persisted.
 *
 *   node test/save.test.js
 */

const { sql, getPool } = require('../db');
const Q = require('../queries');

const CPID = process.env.TEST_CPID || 'D22GP0000001';
const SL = 99999;
const WARD = 999;
const MEMBER = 999;

function params(extra) {
  const base = {
    cpid: { type: sql.NVarChar(32), value: CPID },
    sl: { type: sql.Int, value: SL },
    ward: { type: sql.Int, value: WARD },
    member: { type: sql.Int, value: MEMBER },
    sarpanchName: { type: sql.NVarChar(300), value: 'ટેસ્ટ સરપંચ' },
    mobile: { type: sql.NVarChar(50), value: '9999999999' },
    boothName: { type: sql.NVarChar(300), value: 'ટેસ્ટ બુથ' },
    designPath: { type: sql.NVarChar(500), value: 'C:\\design\\slip.jpeg' },
    sarpanchPhotoPath: { type: sql.NVarChar(500), value: 'C:\\photo\\sp.jpg' },
    spSymbolPath: { type: sql.NVarChar(500), value: 'C:\\symbol\\sp.png' },
    spSymbolName: { type: sql.NVarChar(200), value: 'ARROW' },
    memberName: { type: sql.NVarChar(300), value: 'ટેસ્ટ સભ્ય' },
    memberPhotoPath: { type: sql.NVarChar(500), value: 'C:\\photo\\m.jpg' },
    memberSymbolPath: { type: sql.NVarChar(500), value: 'C:\\symbol\\m.png' },
    memberSymbolName: { type: sql.NVarChar(200), value: 'BANANA' },
    spPhoto: { type: sql.VarBinary(sql.MAX), value: Buffer.from([1, 2, 3, 4]) },
    spSymbolImg: { type: sql.VarBinary(sql.MAX), value: Buffer.from([5, 6, 7, 8]) },
    memberPhoto: { type: sql.VarBinary(sql.MAX), value: null },
    memberSymbolImg: { type: sql.VarBinary(sql.MAX), value: null }
  };
  return Object.assign(base, extra || {});
}

function bind(req, p) {
  Object.keys(p).forEach((k) => req.input(k, p[k].type, p[k].value));
  return req;
}

let failures = 0;
function check(label, ok, detail) {
  console.log('%s  %s%s', ok ? ' PASS ' : ' FAIL ', label, detail ? '  -> ' + detail : '');
  if (!ok) failures++;
}

(async () => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    /* the key must be free, otherwise the test would be meaningless */
    const pre = await bind(new sql.Request(tx), params()).query(Q.EXISTS_CANDIDATE);
    check('test key is unused', pre.recordset.length === 0);

    const ins = await bind(new sql.Request(tx), params()).query(Q.INSERT_CANDIDATE);
    check('INSERT writes one row', ins.rowsAffected[0] === 1, 'rows=' + ins.rowsAffected[0]);

    const exists = await bind(new sql.Request(tx), params()).query(Q.EXISTS_CANDIDATE);
    check('row is found by its four part key', exists.recordset.length === 1);

    const imageSet = ['SARPANCH_PHOTO = @spPhoto', 'SP_SYMBOL = @spSymbolImg'];
    const upd = await bind(
      new sql.Request(tx),
      params({ memberName: { type: sql.NVarChar(300), value: 'બદલેલું નામ' } })
    ).query(Q.updateCandidate(imageSet));
    check('UPDATE touches one row', upd.rowsAffected[0] === 1, 'rows=' + upd.rowsAffected[0]);

    const read = await bind(new sql.Request(tx), params()).query(
      `SELECT MEMBER_NAME, SARPANCH_NAME, Mobile, SP_SYMBOL_NAME, BOOTHNAME,
              DATALENGTH(SARPANCH_PHOTO) AS photoBytes, DATALENGTH(SP_SYMBOL) AS symbolBytes
         FROM tblSPUmedwar
        WHERE CPID = @cpid AND SARPANCH_SL = @sl AND WARD_NO = @ward AND MEMBER_NO = @member`
    );
    const row = read.recordset[0] || {};
    check('member name was updated', row.MEMBER_NAME === 'બદલેલું નામ', String(row.MEMBER_NAME));
    check('gujarati text round trips', row.SARPANCH_NAME === 'ટેસ્ટ સરપંચ', String(row.SARPANCH_NAME));
    check('symbol name stored', row.SP_SYMBOL_NAME === 'ARROW', String(row.SP_SYMBOL_NAME));
    check('photo bytes stored in image column', row.photoBytes === 4, 'bytes=' + row.photoBytes);
    check('symbol bytes stored in image column', row.symbolBytes === 4, 'bytes=' + row.symbolBytes);

    const applyAll = await bind(new sql.Request(tx), params()).query(Q.UPDATE_SARPANCH_BLOCK);
    check('apply-to-all updates the serial', applyAll.rowsAffected[0] >= 1, 'rows=' + applyAll.rowsAffected[0]);
  } finally {
    await tx.rollback();
    console.log('\n-- transaction rolled back, nothing was written --');
  }

  const after = await bind(new sql.Request(pool), params()).query(Q.EXISTS_CANDIDATE);
  check('database is unchanged after rollback', after.recordset.length === 0);

  await pool.close();
  console.log(failures ? '\n%d check(s) failed' : '\nall checks passed', failures);
  process.exit(failures ? 1 : 0);
})().catch((err) => {
  console.error('test crashed:', err.message);
  process.exit(1);
});
