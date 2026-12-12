#!/usr/bin/env node
'use strict';

/* Regenerates the self signed certificate - run it after the machine's name
 * or its LAN address changes, then restart the portal and re-trust the new
 * certs/portal.crt on the devices that had the old one. */

const tls = require('./tls');

const info = tls.generate();
console.log('new certificate written');
console.log('  key   : %s', tls.KEY_FILE);
console.log('  cert  : %s', tls.CRT_FILE);
console.log('  valid : %d days, for %s', tls.DAYS, info.names.concat(info.ips).join(', '));
