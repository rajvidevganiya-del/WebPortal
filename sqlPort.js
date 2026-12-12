'use strict';

/*
 * The desktop application reaches SQL Server over shared memory / named pipes,
 * so the instance here does not listen on the usual TCP port 1433 - it uses a
 * dynamic port instead. The node driver only speaks TCP, so the port is asked
 * of the SQL Browser service (UDP 1434) at start up and whenever a connection
 * has to be rebuilt. That keeps working after a SQL Server restart hands the
 * instance a different port.
 */

const dgram = require('dgram');

const DEFAULT_INSTANCE = 'MSSQLSERVER';

function queryBrowser(host, timeoutMs) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    let done = false;

    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { socket.close(); } catch (err) { /* already closed */ }
      resolve(value);
    };

    const timer = setTimeout(() => finish(''), timeoutMs || 2500);

    socket.on('message', (msg) => finish(msg.slice(3).toString('utf8')));
    socket.on('error', () => finish(''));
    socket.send(Buffer.from([0x02]), 1434, host, (err) => {
      if (err) finish('');
    });
  });
}

/* ServerName;IISSRV;InstanceName;MSSQLSERVER;...;tcp;3572;np;\\...;; */
function parsePort(payload, instanceName) {
  if (!payload) return null;
  const wanted = String(instanceName || DEFAULT_INSTANCE).toUpperCase();
  const blocks = payload
    .split(/ServerName;/)
    .filter(Boolean)
    .map((b) => 'ServerName;' + b);

  for (const block of blocks) {
    const parts = block.split(';');
    const map = {};
    for (let i = 0; i < parts.length - 1; i += 2) {
      if (parts[i] && !(parts[i] in map)) map[parts[i]] = parts[i + 1];
    }
    if (String(map.InstanceName || '').toUpperCase() !== wanted) continue;
    const port = parseInt(map.tcp, 10);
    if (!isNaN(port) && port > 0) return port;
  }
  return null;
}

async function resolvePort(host, instanceName, timeoutMs) {
  try {
    const payload = await queryBrowser(host, timeoutMs);
    return parsePort(payload, instanceName);
  } catch (err) {
    return null;
  }
}

module.exports = { resolvePort, parsePort, DEFAULT_INSTANCE };
