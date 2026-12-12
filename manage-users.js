#!/usr/bin/env node
'use strict';

/*
 * Accounts for the candidate entry portal.
 *
 *   node manage-users.js list
 *   node manage-users.js add <username> ["Full Name"]
 *   node manage-users.js passwd <username>
 *   node manage-users.js disable <username>
 *   node manage-users.js enable  <username>
 *
 * Passwords are always typed in at the prompt (never on the command line, so
 * they stay out of the shell history) and stored as a bcrypt hash.
 */

const readline = require('readline');
const auth = require('./auth');
const { getPool } = require('./db');

function ask(question, { hidden } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const onData = (char) => {
        const s = String(char);
        if (s === '\n' || s === '\r' || s === '\u0004') {
          process.stdin.removeListener('data', onData);
        } else {
          readline.clearLine(process.stdout, 0);
          readline.cursorTo(process.stdout, 0);
          process.stdout.write(question + '*'.repeat(rl.line.length));
        }
      };
      process.stdin.on('data', onData);
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function askNewPassword() {
  const first = await ask('નવો પાસવર્ડ / new password: ', { hidden: true });
  const problem = auth.validatePassword(first);
  if (problem) throw new Error(problem);
  const again = await ask('ફરીથી / confirm      : ', { hidden: true });
  if (first !== again) throw new Error('બંને પાસવર્ડ સરખા નથી / the two passwords do not match');
  return first;
}

function pad(value, width) {
  const s = String(value == null ? '' : value);
  return s + ' '.repeat(Math.max(0, width - s.length));
}

async function main() {
  const [command, username, fullName] = process.argv.slice(2);
  await getPool();
  await auth.ensureSchema();

  switch (command) {
    case 'list': {
      const users = await auth.listUsers();
      if (!users.length) {
        console.log('કોઈ યુઝર નથી / no accounts yet - open /login in the browser to create the first one');
        break;
      }
      console.log(pad('USERNAME', 22) + pad('NAME', 26) + pad('ACTIVE', 8) + 'LAST LOGIN');
      users.forEach((u) => {
        console.log(
          pad(u.USERNAME, 22) +
            pad(u.FULL_NAME || '-', 26) +
            pad(u.IS_ACTIVE ? 'yes' : 'NO', 8) +
            (u.LAST_LOGIN ? new Date(u.LAST_LOGIN).toLocaleString() : 'never')
        );
      });
      break;
    }

    case 'add': {
      if (!username) throw new Error('usage: node manage-users.js add <username> ["Full Name"]');
      const problem = auth.validateUsername(username);
      if (problem) throw new Error(problem);
      const password = await askNewPassword();
      await auth.createUser(username, password, fullName);
      console.log('યુઝર બન્યો / created: %s', username);
      break;
    }

    case 'passwd': {
      if (!username) throw new Error('usage: node manage-users.js passwd <username>');
      if (!(await auth.findUser(username))) throw new Error('યુઝર મળ્યો નથી / no such user');
      const password = await askNewPassword();
      await auth.setPassword(username, password);
      console.log('પાસવર્ડ બદલાયો / password changed for %s', username);
      break;
    }

    case 'disable':
    case 'enable': {
      if (!username) throw new Error(`usage: node manage-users.js ${command} <username>`);
      await auth.setActive(username, command === 'enable');
      console.log('%s is now %s', username, command === 'enable' ? 'active' : 'disabled');
      break;
    }

    default:
      console.log(
        [
          'node manage-users.js list',
          'node manage-users.js add <username> ["Full Name"]',
          'node manage-users.js passwd <username>',
          'node manage-users.js disable <username>',
          'node manage-users.js enable <username>'
        ].join('\n')
      );
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n' + err.message);
    process.exit(1);
  });
