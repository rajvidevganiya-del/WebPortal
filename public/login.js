/* Login / first account screen. */
'use strict';

const el = (id) => document.getElementById(id);
let setupMode = false;

function showError(message) {
  const box = el('error');
  if (!message) {
    box.hidden = true;
    box.textContent = '';
    return;
  }
  box.textContent = message;
  box.hidden = false;
}

async function api(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  let data = {};
  try { data = await res.json(); } catch (err) { data = {}; }
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}

async function boot() {
  /* follow the theme chosen in the portal */
  try {
    const saved = localStorage.getItem('gp-theme');
    if (saved) document.documentElement.dataset.theme = saved;
  } catch (err) { /* private mode */ }

  try {
    const state = await (await fetch('/api/auth/state')).json();
    setupMode = Boolean(state.needsSetup);
  } catch (err) {
    showError('સર્વર સાથે જોડાણ થયું નથી / cannot reach the server');
  }

  if (setupMode) {
    el('title').textContent = 'પહેલો યુઝર બનાવો';
    el('subtitle').textContent =
      'આ પોર્ટલ માં હજુ કોઈ યુઝર નથી. પહેલું એકાઉન્ટ બનાવો — પછી આ સ્ક્રીન લોગીન માટે જ વપરાશે.';
    el('submit').textContent = 'એકાઉન્ટ બનાવો';
    el('fullNameField').hidden = false;
    el('confirmField').hidden = false;
    el('password').setAttribute('autocomplete', 'new-password');
    el('confirm').required = true;
  }

  el('peek').addEventListener('click', () => {
    const pw = el('password');
    pw.type = pw.type === 'password' ? 'text' : 'password';
    el('peek').textContent = pw.type === 'password' ? '👁' : '🙈';
    pw.focus();
  });

  el('form').addEventListener('submit', submit);
  el('username').focus();
}

async function submit(ev) {
  ev.preventDefault();
  showError('');

  const username = el('username').value.trim();
  const password = el('password').value;
  const button = el('submit');
  const label = button.textContent;

  if (setupMode && password !== el('confirm').value) {
    showError('બંને પાસવર્ડ સરખા નથી / the two passwords do not match');
    return;
  }

  button.disabled = true;
  button.textContent = '…';
  try {
    if (setupMode) {
      await api('/api/auth/setup', { username, password, fullName: el('fullName').value.trim() });
    } else {
      await api('/api/auth/login', { username, password });
    }
    window.location.replace('/');
  } catch (err) {
    showError(err.message);
    el('password').value = '';
    el('password').focus();
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

boot();
