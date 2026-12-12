'use strict';

/*
 * HTTPS for the portal.
 *
 * Passwords are typed into this app, so it should not run over plain http on
 * the office wifi. There is no public domain here, so the certificate is a
 * self signed one, generated on first start and valid for this machine's name
 * and its current addresses. Install certs/portal.crt once on each device and
 * the browser warning goes away; see the README.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const selfsigned = require('selfsigned');

const CERT_DIR = process.env.GP_CERT_DIR || path.join(__dirname, 'certs');
const KEY_FILE = path.join(CERT_DIR, 'portal.key');
const CRT_FILE = path.join(CERT_DIR, 'portal.crt');
const DAYS = 825;

/* every name and address this machine can be reached by */
function subjectNames() {
  const names = ['localhost', os.hostname()];
  const ips = ['127.0.0.1', '::1'];
  const nics = os.networkInterfaces();
  Object.keys(nics).forEach((nic) => {
    (nics[nic] || []).forEach((addr) => {
      if (addr.internal) return;
      if (addr.family === 'IPv4' || addr.family === 4) ips.push(addr.address);
    });
  });
  return {
    names: Array.from(new Set(names.filter(Boolean))),
    ips: Array.from(new Set(ips))
  };
}

function generate() {
  const { names, ips } = subjectNames();
  const altNames = names
    .map((value) => ({ type: 2, value })) /* 2 = dNSName */
    .concat(ips.map((value) => ({ type: 7, ip: value }))); /* 7 = iPAddress */

  const pems = selfsigned.generate(
    [
      { name: 'commonName', value: names[1] || 'localhost' },
      { name: 'organizationName', value: 'Gram Panchayat Candidate Entry Portal' }
    ],
    {
      days: DAYS,
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [
        { name: 'basicConstraints', cA: true },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, keyCertSign: true },
        { name: 'extKeyUsage', serverAuth: true },
        { name: 'subjectAltName', altNames }
      ]
    }
  );

  fs.mkdirSync(CERT_DIR, { recursive: true });
  fs.writeFileSync(KEY_FILE, pems.private, { mode: 0o600 });
  fs.writeFileSync(CRT_FILE, pems.cert);
  return { key: pems.private, cert: pems.cert, generated: true, names, ips };
}

/* Returns { key, cert, ... } or null when https is switched off. */
function ensureCert(force) {
  if (!force && /^(0|false|no)$/i.test(String(process.env.GP_HTTPS || 'on'))) return null;

  if (process.env.GP_TLS_KEY && process.env.GP_TLS_CERT) {
    return {
      key: fs.readFileSync(process.env.GP_TLS_KEY),
      cert: fs.readFileSync(process.env.GP_TLS_CERT),
      generated: false,
      supplied: true
    };
  }

  if (!force) {
    try {
      const key = fs.readFileSync(KEY_FILE);
      const cert = fs.readFileSync(CRT_FILE);
      if (key.length && cert.length) return { key, cert, generated: false };
    } catch (err) {
      /* nothing usable on disk yet */
    }
  }
  return generate();
}

module.exports = { ensureCert, generate, subjectNames, CERT_DIR, KEY_FILE, CRT_FILE, DAYS };
