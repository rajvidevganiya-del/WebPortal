'use strict';

const sql = require('mssql');
const config = require('./config');
const { resolvePort } = require('./sqlPort');

let poolPromise = null;
let lastPort = null;

async function buildConfig() {
  const cfg = JSON.parse(JSON.stringify(config.sql));
  if (!cfg.port && !cfg.options.instanceName) {
    const port = await resolvePort(cfg.server, config.instanceName);
    if (port) {
      cfg.port = port;
      lastPort = port;
      console.log('[db] SQL Browser reports %s on tcp %d', cfg.server, port);
    } else {
      cfg.port = 1433;
      console.warn('[db] SQL Browser did not answer - falling back to tcp 1433');
    }
  }
  return cfg;
}

function getPool() {
  if (!poolPromise) {
    poolPromise = buildConfig()
      .then((cfg) => new sql.ConnectionPool(cfg).connect())
      .then((pool) => {
        console.log(
          '[db] connected to %s%s / %s',
          config.sql.server,
          lastPort ? ':' + lastPort : '',
          config.sql.database
        );
        pool.on('error', () => {
          poolPromise = null;
        });
        return pool;
      })
      .catch((err) => {
        poolPromise = null;
        throw err;
      });
  }
  return poolPromise;
}

function bind(req, params) {
  Object.keys(params || {}).forEach((name) => {
    const p = params[name];
    if (p !== null && typeof p === 'object' && !Buffer.isBuffer(p) && 'type' in p) {
      req.input(name, p.type, p.value);
    } else {
      req.input(name, p);
    }
  });
  return req;
}

async function run(text, params) {
  const pool = await getPool();
  return bind(pool.request(), params).query(text);
}

/** Runs a parameterised query and returns the rows. */
async function query(text, params) {
  const result = await run(text, params);
  return result.recordset || [];
}

/** Runs a statement and returns the number of rows affected. */
async function execute(text, params) {
  const result = await run(text, params);
  return result.rowsAffected && result.rowsAffected[0] ? result.rowsAffected[0] : 0;
}

module.exports = { sql, getPool, query, execute };