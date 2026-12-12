'use strict';

/*
 * Configuration for the candidate entry portal.
 *
 * The connection string and the slip design path are read from the desktop
 * application's app.config, so both tools always point at the same database.
 * Anything can be overridden with an environment variable.
 */

const fs = require('fs');
const path = require('path');

const APP_CONFIG = path.join(__dirname, '..', 'CrystalReportsApplication1', 'app.config');

function readAppSetting(key) {
  try {
    const xml = fs.readFileSync(APP_CONFIG, 'utf8');
    const re = new RegExp('<add\\s+key="' + key + '"\\s+value="([^"]*)"', 'i');
    const m = xml.match(re);
    return m ? m[1] : '';
  } catch (err) {
    return '';
  }
}

/* "Data Source=IISSRV;Initial Catalog=NP2026;User ID=sa;password=xxx;" */
function parseConnectionString(cs) {
  const out = {};
  String(cs || '')
    .split(';')
    .filter(Boolean)
    .forEach((part) => {
      const i = part.indexOf('=');
      if (i < 0) return;
      out[part.slice(0, i).trim().toLowerCase().replace(/\s+/g, '')] = part.slice(i + 1).trim();
    });

  const serverRaw = out['datasource'] || out['server'] || 'localhost';
  const [host, instanceOrPort] = serverRaw.split('\\');
  const cfg = {
    server: host.split(',')[0],
    database: out['initialcatalog'] || out['database'] || '',
    user: out['userid'] || out['uid'] || out['user'] || '',
    password: out['password'] || out['pwd'] || '',
    options: { encrypt: false, trustServerCertificate: true, enableArithAbort: true },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    requestTimeout: 120000
  };
  if (instanceOrPort) cfg.options.instanceName = instanceOrPort;
  const portPart = process.env.GP_SQL_PORT || serverRaw.split(',')[1];
  if (portPart) cfg.port = parseInt(portPart, 10);  
  return cfg;
}

/* const connectionString = process.env.GP_SQL || readAppSetting('cnnSQL');*/
const connectionString = "Data Source=192.168.0.150,3572;Initial Catalog=NP2026;User ID=sa;Password=iis#2025;";

module.exports = {
  port: parseInt(process.env.PORT || '4050', 10),
  httpsPort: parseInt(process.env.GP_HTTPS_PORT || '4443', 10),
  sql: parseConnectionString(connectionString),
  /* default instance unless the data source names one (IISSRV\SQLEXPRESS) */
  instanceName: process.env.GP_SQL_INSTANCE || 'MSSQLSERVER',
  hasConnectionString: Boolean(connectionString),
  /* districts the desktop app allows (modGen.ValidDist) */
  validDistricts: (process.env.GP_DISTRICTS || '22,24,25')
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n)),
  slipImagePath: process.env.GP_SLIP_IMAGE || readAppSetting('SlipImagePath'),
  uploadDir: process.env.GP_UPLOADS || path.join(__dirname, 'uploads'),
  appConfigPath: APP_CONFIG
};
