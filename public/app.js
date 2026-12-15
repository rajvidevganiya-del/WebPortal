/* Candidate entry portal - talks to the same NP2026 database as the desktop
- form (frmCandidateEntry).  No build step: plain ES2019 in one file. */
'use strict';

const $ = (sel) => document.querySelector(sel);
const el = {};
[
  'dist', 'taluka', 'vill', 'cpid', 'boothName',
  'sarpanchSl', 'sarpanchName', 'mobile',
  'spSymbolName', 'spSymbolPath', 'spPhotoPath',
  'spSymbolThumb', 'spSymbolThumbEmpty', 'spSymbolPreview', 'spPhotoPreview',
  'designPath', 'designPreview',
  'ward', 'memberNo', 'memberName',
  'memberSymbolName', 'memberSymbolPath', 'memberPhotoPath',
  'memberSymbolThumb', 'memberSymbolThumbEmpty', 'memberSymbolPreview', 'memberPhotoPreview',
  'memberList', 'memberMode', 'reloadList',
  'statVillageVoters', 'statWardVoters', 'statWards',
  'saveBtn', 'clearBtn', 'applyAllBtn', 'ctxLine',
  'sheet', 'symbolGrid', 'symbolSearch', 'symbolCount', 'sheetTitle',
  'dbChip', 'dbChipText', 'themeBtn', 'banner', 'toasts',
  'userChip', 'userName', 'logoutBtn', 'badgeVillage', 'badgeSarpanch',
  'badgeMember', 'badgeList', 'wardCoverage', 
 'globalSearchInput', 'globalSearchResults', 'searchCount',
  'slipTitle', 'slipPanelName', 'slipSlogan', 'slipAppeal', 'slipPollTime',
  'slipPublisher', 'slipBgColor','slipLayoutType', 'customSlipPreview',
  'saveSlipTplBtn', 'goPrintSlipBtn', 'loadSlipVotersBtn',
  'downloadSlipsPdfBtn', 'shareMenuBtn', 'shareMenu',
  'shareBulkWhatsappBtn', 'shareBulkEmailBtn','shareBulkNativeBtn',
  'printSlipsNowBtn', 'printSlipWard', 'printSlipSearch', 'printSlipLimit',
  'slipPrintSheet', 'slipCustomPhotoFile', 'slipPickSymbolBtn', 'slipCustomSymbolFile',
  'printSlipsPerPage','printPaperSize','printReport','pdfDownloadBtn',
  'slipGamName', 'slipGamRightFile',
].forEach((id) => { el[id] = document.getElementById(id); });

const state = {
  meta: null,
  symbols: [],
  byId: new Map(),
  pick: null,          /* 'sp' | 'member' while the sheet is open */
  symbol: { sp: null, member: null },
  wards: [],
  loadedKey: null,     /* cpid|serial already pulled from the server */
  editing: null,       /* { ward, member } when an existing row is open */
  savedMembers: []
};

/* --------------------------------------------------------------- utilities */

async function api(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (err) { data = { error: text }; }
  if (res.status === 401) {
    window.location.replace('/login');
    throw new Error('લોગીન જરૂરી છે');
  }
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function toast(message, kind) {
  const node = document.createElement('div');
  node.className = 'toast' + (kind ? ' ' + kind : '');
  node.textContent = message;
  el.toasts.appendChild(node);
  setTimeout(() => node.remove(), kind === 'bad' ? 7000 : 4000);
}

function fillSelect(select, items, placeholder) {
  select.innerHTML = '';
  const opt0 = document.createElement('option');
  opt0.value = '';
  opt0.textContent = placeholder;
  select.appendChild(opt0);
  items.forEach((it) => {
    const o = document.createElement('option');
    o.value = it.value;
    o.textContent = it.label;
    select.appendChild(o);
  });
  select.disabled = items.length === 0;
  if (select._syncCombo) select._syncCombo();
}

function makeSearchable(select) {
  if (!select || select.dataset.comboReady) return;
  select.dataset.comboReady = '1';

  const wrap = document.createElement('div');
  wrap.className = 'combo-wrap';
  select.parentNode.insertBefore(wrap, select);
  wrap.appendChild(select);

  const input = document.createElement('input');
  input.type = 'text';
  input.lang = 'gu';
  input.className = 'combo-input';
  input.autocomplete = 'off';
  input.placeholder = select.options[0] ? select.options[0].textContent : '';

  const menu = document.createElement('div');
  menu.className = 'combo-menu';
  menu.hidden = true;

  wrap.append(input, menu);
  select.style.display = 'none';

  function syncFromSelect() {
    const opt = select.options[select.selectedIndex];
    input.placeholder = select.options[0] ? select.options[0].textContent : '';
    input.value = opt && opt.value ? opt.textContent : '';
    input.disabled = select.disabled;
  }

  function renderMenu(filterText) {
    const q = (filterText || '').trim().toLowerCase();
    menu.innerHTML = '';
    const opts = Array.from(select.options).filter((o) => o.value !== '');
    const matches = q
      ? opts.filter((o) => o.textContent.toLowerCase().includes(q))
      : opts;

    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'combo-empty';
      empty.textContent = 'કોઈ પરિણામ મળ્યું નથી';
      menu.appendChild(empty);
      return;
    }

    matches.forEach((o) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'combo-item' + (o.value === select.value ? ' active' : '');
      item.textContent = o.textContent;
      item.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        select.value = o.value;
        input.value = o.textContent;
        menu.hidden = true;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      menu.appendChild(item);
    });
  }

  input.addEventListener('focus', () => {
    if (input.disabled) return;
    renderMenu('');
    menu.hidden = false;
  });

  input.addEventListener('click', () => {
    if (input.disabled) return;
    renderMenu('');
    menu.hidden = false;
  });

  input.addEventListener('input', () => {
    renderMenu(input.value);
    menu.hidden = false;
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      menu.hidden = true;
      syncFromSelect();
    }, 150);
  });

  select._syncCombo = syncFromSelect;
  syncFromSelect();
}

function setPreview(img, src) {
  const caption = img.parentElement ? img.parentElement.querySelector('figcaption') : null;
  if (!img.dataset.wired) {
    /* a path that only exists on another machine must not leave a broken icon,
       but it should say so rather than going quietly blank */
    if (caption) caption.dataset.label = caption.textContent;
    img.addEventListener('error', () => {
      img.style.visibility = 'hidden';
      if (caption && img.getAttribute('src')) caption.textContent = 'ફાઈલ મળી નથી';
    });
    img.addEventListener('load', () => {
      img.style.visibility = 'visible';
      if (caption) caption.textContent = caption.dataset.label;
    });
    img.dataset.wired = '1';
  }
  if (caption && caption.dataset.label) caption.textContent = caption.dataset.label;
  if (src) {
    img.style.visibility = 'hidden';
    img.src = src;
  } else {
    img.removeAttribute('src');
    img.style.visibility = 'hidden';
  }
}

const localImage = (p) => (p ? '/api/local-image?path=' + encodeURIComponent(p) + '&t=' + Date.now() : '');
const symbolImage = (id) => '/api/symbols/' + id + '/image';
const num = (v) => {
  const n = parseInt(String(v == null ? '' : v).trim(), 10);
  return isNaN(n) ? null : n;
};

function markBad(node, bad) {
  const target = node._syncCombo ? node.parentElement.querySelector('.combo-input') : node;
  if (target) target.classList.toggle('bad', Boolean(bad));
}

/* -------------------------------------------------------------------- theme */

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('gp-theme'); } catch (err) { /* private mode */ }
  if (saved) document.documentElement.dataset.theme = saved;
  el.themeBtn.addEventListener('click', () => {
    const now = document.documentElement.dataset.theme;
    const dark = now
      ? now === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('gp-theme', next); } catch (err) { /* ignore */ }
  });
}

/* --------------------------------------------------------------- bootstrap */

async function boot() {
  initTheme();
  wireEvents();
  makeSearchable(el.dist);
  makeSearchable(el.taluka);
  makeSearchable(el.vill);
  makeSearchable(el.ward);
  showSignedInUser();

  try {
    state.meta = await api('/api/meta');
  } catch (err) {
    el.dbChip.className = 'chip bad';
    el.dbChipText.textContent = 'સર્વર બંધ';
    showBanner('સર્વર સાથે જોડાણ થયું નથી : ' + err.message);
    return;
  }
  const m = state.meta;
  el.dbChip.className = 'chip ' + (m.dbOk ? 'ok' : 'bad');
  el.dbChipText.textContent = m.dbOk ? m.database + ' @ ' + m.server : 'DB error';
  if (!m.dbOk) showBanner('ડેટાબેઝ : ' + m.dbError);
  if (m.slipImagePath) {
    el.designPath.value = m.slipImagePath;
    setPreview(el.designPreview, localImage(m.slipImagePath));
  }

  await Promise.all([loadDistricts(), loadSymbols()]);
  loadSavedSlipTemplate();
  renderCustomSlipPreview();
  updateContext();
}

async function showSignedInUser() {
  try {
    const me = await api('/api/auth/me');
    if (!me.user) return;
    el.userName.textContent = me.user.fullName || me.user.username;
    el.userChip.hidden = false;
  } catch (err) {
    /* api() already sent us to the login page on a 401 */
  }
}

async function logout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch (err) {
    /* going to the login page either way */
  }
  window.location.replace('/login');
}

function showBanner(text) {
  el.banner.textContent = text;
  el.banner.hidden = false;
}

async function loadDistricts() {
  try {
    const list = await api('/api/districts');
    fillSelect(el.dist, list, 'જિલ્લો પસંદ કરો');
    if (list.length === 1) {
      el.dist.value = list[0].value;
      if (el.dist._syncCombo) el.dist._syncCombo();
      await onDistrict();
    } else if (el.dist._syncCombo) {
      el.dist._syncCombo();
    }
  } catch (err) {
    toast('જિલ્લા લોડ થયા નથી : ' + err.message, 'bad');
  }
}
async function loadSymbols() {
  try {
    state.symbols = await api('/api/symbols');
    state.byId = new Map(state.symbols.map((s) => [s.id, s]));
  } catch (err) {
    toast('નિશાન ની યાદી લોડ થઈ નથી : ' + err.message, 'bad');
  }
}

/* ------------------------------------------------------------- cascades */

async function onDistrict() {
  const dist = num(el.dist.value);
  fillSelect(el.taluka, [], 'તાલુકો પસંદ કરો');
  fillSelect(el.vill, [], 'ગામ પસંદ કરો');
  resetVillage();
  if (dist === null) return;
  const list = await api('/api/talukas?dist=' + dist);
  fillSelect(el.taluka, list, 'તાલુકો પસંદ કરો');
}

async function onTaluka() {
  const dist = num(el.dist.value);
  const taluka = el.taluka.value;
  fillSelect(el.vill, [], 'ગામ પસંદ કરો');
  resetVillage();
  if (dist === null || !taluka) return;
  const list = await api('/api/villages?dist=' + dist + '&taluka=' + encodeURIComponent(taluka));
  fillSelect(el.vill, list, 'ગામ પસંદ કરો');
}

function resetVillage() {
  el.cpid.value = '';
  state.loadedKey = null;
  state.wards = [];
  state.savedMembers = [];
  fillSelect(el.ward, [], 'વોર્ડ પસંદ કરો');
  el.statVillageVoters.textContent = '—';
  el.statWardVoters.textContent = '—';
  el.statWards.textContent = '—';
  el.wardCoverage.innerHTML = '';
  el.badgeList.hidden = true;
  el.memberList.innerHTML = '<p class="empty">ગામ અને સરપંચ ક્રમ નંબર ભરો.</p>';
  updateContext();
}

async function onVillage() {
  const cpid = el.vill.value;
  resetVillage();
  loadedVoters = [];
  if (!cpid) return;
  el.cpid.value = cpid;

  const data = await api('/api/wards?cpid=' + encodeURIComponent(cpid));
  state.wards = data.wards;
  fillSelect(
    el.ward,
    data.wards.map((w) => ({
      value: w.ward,
      label: 'વોર્ડ ' + w.ward + (w.name ? ' · ' + w.name : '') + '  (' + w.voters + ')'
    })),
    'વોર્ડ પસંદ કરો'
  );
  el.statVillageVoters.textContent = data.totalVoters.toLocaleString('en-IN');
  el.statWards.textContent = data.wards.length;
  if (!el.boothName.value.trim() && data.village) {
    el.boothName.value = 'પ્રાથમિક શાળા, ' + data.village.name;
  }
  if (data.wards.length) {
    el.ward.value = data.wards[0].ward;
    if (el.ward._syncCombo) el.ward._syncCombo();
    onWard();
  }

  // Auto-load first saved Sarpanch if serial is blank, or reload current serial
  if (num(el.sarpanchSl.value) !== null) {
    await loadSarpanch(true);
  } else {
    const existing = await api('/api/search?q=' + encodeURIComponent(cpid.split('|')[0]));
    const first = existing.find((r) => r.cpid === cpid.split('|')[0]);
    if (first && first.sarpanchSl != null) {
      el.sarpanchSl.value = first.sarpanchSl;
      await loadSarpanch(true);
    }
  }

  // Pre-load real SQL voters so Step 5 Live Preview & Step 6 Print Slip have real data immediately
  await loadVotersForSlip();
  renderCustomSlipPreview();
  updateContext();
}

function onWard() {
  const w = num(el.ward.value);
  const found = state.wards.find((x) => x.ward === w);
  el.statWardVoters.textContent = found ? found.voters.toLocaleString('en-IN') : '—';
  updateContext();
}

/* ------------------------------------------------------------ symbol sheet */

function openSheet(which) {
  state.pick = which;
  el.symbolSearch.value = ''; /* a stale search term hid every symbol */
  el.sheetTitle.textContent = which === 'sp' ? 'સરપંચ નું નિશાન પસંદ કરો' : 'સભ્ય નું નિશાન પસંદ કરો';
  el.sheet.hidden = false;
  document.body.style.overflow = 'hidden';
  renderSymbolGrid();
  setTimeout(() => el.symbolSearch.focus(), 40);
}

function closeSheet() {
  el.sheet.hidden = true;
  state.pick = null;
  document.body.style.overflow = '';
}

function renderSymbolGrid() {
  const q = el.symbolSearch.value.trim().toLowerCase();
  const current = state.pick ? state.symbol[state.pick] : null;
  const list = q
    ? state.symbols.filter((s) => s.name.toLowerCase().includes(q))
    : state.symbols;

  el.symbolCount.textContent = list.length + ' / ' + state.symbols.length;
  el.symbolGrid.innerHTML = '';

  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'કોઈ નિશાન મળ્યું નથી.';
    el.symbolGrid.appendChild(p);
    return;
  }

  const frag = document.createDocumentFragment();
  list.slice(0, 400).forEach((s) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'symbol-card' + (current && current.id === s.id ? ' selected' : '');
    card.dataset.id = s.id;

    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = s.name;
    img.src = symbolImage(s.id);
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });

    const name = document.createElement('span');
    name.textContent = s.name;

    card.append(img, name);
    frag.appendChild(card);
  });
  el.symbolGrid.appendChild(frag);
}

function applySymbol(which, symbol) {
  state.symbol[which] = symbol;
  const isSp = which === 'sp';
  const thumb = isSp ? el.spSymbolThumb : el.memberSymbolThumb;
  const empty = isSp ? el.spSymbolThumbEmpty : el.memberSymbolThumbEmpty;
  const nameInput = isSp ? el.spSymbolName : el.memberSymbolName;
  const pathInput = isSp ? el.spSymbolPath : el.memberSymbolPath;
  const preview = isSp ? el.spSymbolPreview : el.memberSymbolPreview;

  if (!symbol) {
    thumb.hidden = true;
    thumb.removeAttribute('src');
    empty.hidden = false;
    empty.className = 'symbol-btn-empty';
    empty.textContent = 'નિશાન પસંદ કરો';
    setPreview(preview, '');
    return;
  }

  if (which === 'member' && state.savedMembers.length) {
    const dup = state.savedMembers.find(
      (r) =>
        r.wardNo === num(el.ward.value) &&
        r.memberNo !== num(el.memberNo.value) &&
        (r.memberSymbolName || '').trim().toLowerCase() === symbol.name.trim().toLowerCase()
    );
    if (dup) {
      toast(`ચેતવણી: "${symbol.name}" નિશાન આ વોર્ડ ના સભ્ય ${dup.memberNo} (${dup.memberName}) ને પહેલેથી આપેલ છે!`, 'bad');
    }
  }

  thumb.src = symbolImage(symbol.id);
  thumb.hidden = false;
  empty.hidden = false;
  empty.className = 'symbol-btn-name';
  empty.textContent = symbol.name;
  nameInput.value = symbol.name;
  pathInput.value = symbol.path;
  setPreview(preview, symbolImage(symbol.id));
}

/* finds the tblSymbols row behind a saved name / path */
function findSymbol(name, path) {
  const n = (name || '').trim().toLowerCase();
  const p = (path || '').trim().toLowerCase();
  return (
    (n && state.symbols.find((s) => s.name.trim().toLowerCase() === n)) ||
    (p && state.symbols.find((s) => s.path.trim().toLowerCase() === p)) ||
    null
  );
}

/* ---------------------------------------------------------------- uploads */

async function uploadFile(file) {
  const form = new FormData();
  form.append('file', file);
  return api('/api/upload', { method: 'POST', body: form });
}

function wireUploader(box) {
  const kind = box.dataset.upload;
  const input = box.querySelector('input[type=file]');
  const button = box.querySelector('[data-act=browse]');

  button.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'અપલોડ…';
    try {
      const res = await uploadFile(file);
      if (kind === 'spPhoto') {
        el.spPhotoPath.value = res.path;
        setPreview(el.spPhotoPreview, res.url);
      } else if (kind === 'memberPhoto') {
        el.memberPhotoPath.value = res.path;
        setPreview(el.memberPhotoPreview, res.url);
      } else if (kind === 'design') {
        el.designPath.value = res.path;
        setPreview(el.designPreview, res.url);
        document.querySelector('input[name=designMode][value=custom]').checked = true;
      }
      toast('ફાઈલ અપલોડ થઈ : ' + res.name, 'ok');
    } catch (err) {
      toast('અપલોડ ફેલ : ' + err.message, 'bad');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}

/* ------------------------------------------------------------ load records */

async function loadSarpanch(force) {
  const cpid = el.cpid.value.trim();
  const sl = num(el.sarpanchSl.value);
  if (!cpid || sl === null) return;

  /* change and blur both fire for one edit - load the serial only once */
  const key = cpid + '|' + sl;
  if (!force && state.loadedKey === key) return;
  state.loadedKey = key;

  let data;
  try {
    data = await api('/api/sarpanch?cpid=' + encodeURIComponent(cpid) + '&sl=' + sl);
  } catch (err) {
    toast('રેકોર્ડ વાંચવામાં ભૂલ : ' + err.message, 'bad');
    return;
  }

  if (!data.found) {
    el.sarpanchName.value = '';
    el.mobile.value = '';
    el.spSymbolName.value = '';
    el.spSymbolPath.value = '';
    el.spPhotoPath.value = '';
    applySymbol('sp', null);
    setPreview(el.spPhotoPreview, '');
    if (state.meta && state.meta.slipImagePath && isNormalDesign()) {
      el.designPath.value = state.meta.slipImagePath;
      setPreview(el.designPreview, localImage(state.meta.slipImagePath));
    }
    await loadMemberList();
    updateContext();
    toast('નવો સરપંચ ક્રમ નંબર ' + sl, '');
    return;
  }

  const r = data.record || data;
  el.sarpanchName.value = r.sarpanchName;
  el.mobile.value = r.mobile;
  el.spSymbolName.value = r.spSymbolName;
  el.spSymbolPath.value = r.spSymbolPath;
  el.spPhotoPath.value = r.sarpanchPhotoPath;
  if (r.boothName) el.boothName.value = r.boothName;
  if (r.designPath) {
    el.designPath.value = r.designPath;
    setPreview(el.designPreview, localImage(r.designPath));
  }
  setPreview(el.spPhotoPreview, r.sarpanchPhotoPath ? localImage(r.sarpanchPhotoPath) : '');

  const sym = findSymbol(r.spSymbolName, r.spSymbolPath);
  if (sym) applySymbol('sp', sym);
  else {
    applySymbol('sp', null);
    el.spSymbolName.value = r.spSymbolName;
    el.spSymbolPath.value = r.spSymbolPath;
    setPreview(el.spSymbolPreview, r.spSymbolPath ? localImage(r.spSymbolPath) : '');
  }
  await loadMemberList();
  updateContext();
}

async function loadMemberList() {
  const cpid = el.cpid.value.trim();
  const sl = num(el.sarpanchSl.value);
  if (!cpid || sl === null) {
    el.memberList.innerHTML = '<p class="empty">ગામ અને સરપંચ ક્રમ નંબર ભરો.</p>';
    return;
  }
  let rows = [];
  try {
    rows = await api('/api/members?cpid=' + encodeURIComponent(cpid) + '&sl=' + sl);
  } catch (err) {
    el.memberList.innerHTML = '<p class="empty">યાદી વાંચવામાં ભૂલ : ' + err.message + '</p>';
    return;
  }

  state.savedMembers = rows;
  el.badgeList.textContent = rows.length;
  el.badgeList.hidden = rows.length === 0;

  /* Render ward coverage pills */
  el.wardCoverage.innerHTML = '';
  state.wards.forEach((w) => {
    const count = rows.filter((r) => r.wardNo === w.ward).length;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'ward-pill' + (count > 0 ? ' done' : '');
    pill.textContent = `વોર્ડ ${w.ward} (${count})`;
    pill.title = count > 0 ? `${count} સભ્ય સેવ થયેલ છે` : 'આ વોર્ડ માં હજુ સભ્ય બાકી છે — ક્લિક કરો';
    pill.addEventListener('click', () => {
      el.ward.value = w.ward;
      if (el.ward._syncCombo) el.ward._syncCombo();
      onWard();
      switchView('member');
      el.memberName.focus();
    });
    el.wardCoverage.appendChild(pill);
  });

  if (!rows.length) {
    el.memberList.innerHTML = '<p class="empty">આ સરપંચ ક્રમ નંબર માટે કોઈ સભ્ય સેવ થયેલ નથી.</p>';
    return;
  }

  el.memberList.innerHTML = '';
  rows.forEach((r) => {
    const sym = findSymbol(r.memberSymbolName, r.memberSymbolPath);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'row';
    if (state.editing && state.editing.ward === r.wardNo && state.editing.member === r.memberNo) {
      row.classList.add('active');
    }
    row.dataset.ward = r.wardNo;
    row.dataset.member = r.memberNo;

    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    const src = sym ? symbolImage(sym.id) : localImage(r.memberSymbolPath);
    if (src) img.src = src;
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });

    const main = document.createElement('div');
    main.className = 'row-main';
    const b = document.createElement('b');
    b.textContent = r.memberName || '(નામ નથી)';
    const small = document.createElement('small');
    small.textContent =
      'વોર્ડ ' + r.wardNo + ' · સભ્ય ' + r.memberNo + (r.memberSymbolName ? ' · ' + r.memberSymbolName : '');
    main.append(b, small);

    const tag = document.createElement('span');
    tag.className = 'row-tag';
    tag.textContent = 'ખોલો';

    row.append(img, main, tag);
    el.memberList.appendChild(row);
  });
}

async function loadMember(ward, member) {
  const cpid = el.cpid.value.trim();
  const sl = num(el.sarpanchSl.value);
  if (!cpid || sl === null) return;
  const data = await api(
    '/api/member?cpid=' + encodeURIComponent(cpid) + '&sl=' + sl + '&ward=' + ward + '&member=' + member
  );
  if (!data.found) return;
  const r = data.record;

  el.ward.value = r.wardNo;
  if (el.ward._syncCombo) el.ward._syncCombo();
  onWard();
  el.memberNo.value = r.memberNo;
  el.memberName.value = r.memberName;
  el.memberSymbolName.value = r.memberSymbolName;
  el.memberSymbolPath.value = r.memberSymbolPath;
  el.memberPhotoPath.value = r.memberPhotoPath;
  setPreview(el.memberPhotoPreview, r.memberPhotoPath ? localImage(r.memberPhotoPath) : '');

  const sym = findSymbol(r.memberSymbolName, r.memberSymbolPath);
  if (sym) applySymbol('member', sym);
  else {
    applySymbol('member', null);
    el.memberSymbolName.value = r.memberSymbolName;
    el.memberSymbolPath.value = r.memberSymbolPath;
    setPreview(el.memberSymbolPreview, r.memberSymbolPath ? localImage(r.memberSymbolPath) : '');
  }

  state.editing = { ward: r.wardNo, member: r.memberNo };
  el.memberMode.textContent = 'વોર્ડ ' + r.wardNo + ' / સભ્ય ' + r.memberNo + ' માં સુધારો';
  await loadMemberList();
  updateContext();
  switchView('member');
  el.memberName.focus();
}

/* ------------------------------------------------------------------- save */

const isNormalDesign = () => document.querySelector('input[name=designMode]:checked').value === 'normal';

function validate() {
  const problems = [];
  let firstBadView = null;
  const checks = [
    [el.cpid, el.cpid.value.trim() !== '', 'ગામ પસંદ કરો', 'village'],
    [el.sarpanchSl, num(el.sarpanchSl.value) !== null, 'સરપંચ ક્રમ નંબર ભરો', 'sarpanch'],
    [el.ward, num(el.ward.value) !== null, 'વોર્ડ પસંદ કરો', 'member'],
    [el.memberNo, num(el.memberNo.value) !== null, 'સભ્ય ક્રમ નંબર ભરો', 'member']
  ];
  checks.forEach(([node, ok, msg, view]) => {
    markBad(node, !ok);
    if (!ok) {
      problems.push(msg);
      if (!firstBadView) firstBadView = view;
    }
  });
  if (firstBadView) switchView(firstBadView);
  return problems;
}

function payload() {
  return {
    cpid: el.cpid.value.trim(),
    sarpanchSl: num(el.sarpanchSl.value),
    sarpanchName: el.sarpanchName.value.trim(),
    mobile: el.mobile.value.trim(),
    boothName: el.boothName.value.trim(),
    designPath: el.designPath.value.trim(),
    sarpanchPhotoPath: el.spPhotoPath.value.trim(),
    spSymbolId: state.symbol.sp ? state.symbol.sp.id : null,
    spSymbolName: el.spSymbolName.value.trim(),
    spSymbolPath: el.spSymbolPath.value.trim(),
    wardNo: num(el.ward.value),
    memberNo: num(el.memberNo.value),
    memberName: el.memberName.value.trim(),
    memberPhotoPath: el.memberPhotoPath.value.trim(),
    memberSymbolId: state.symbol.member ? state.symbol.member.id : null,
    memberSymbolName: el.memberSymbolName.value.trim(),
    memberSymbolPath: el.memberSymbolPath.value.trim()
  };
}

async function save() {
  const problems = validate();
  if (problems.length) {
    toast(problems.join('\n'), 'bad');
    return;
  }
  el.saveBtn.disabled = true;
  try {
    const res = await api('/api/candidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload())
    });
    toast(res.mode === 'insert' ? 'રેકોર્ડ સેવ થયો' : 'રેકોર્ડ અપડેટ થયો', 'ok');
    (res.notes || []).forEach((n) => toast(n, ''));
    state.editing = null;
    el.memberMode.textContent = 'નવો સભ્ય';
    nextMember();
    await loadMemberList();
  } catch (err) {
    toast('સેવ ફેલ : ' + err.message, 'bad');
  } finally {
    el.saveBtn.disabled = false;
  }
}

/* after a save the member block is emptied and the serial steps on by one */
function nextMember() {
  const n = num(el.memberNo.value);
  clearMember();
  if (n !== null) el.memberNo.value = n + 1;
  el.memberName.focus();
  updateContext();
}

function clearMember() {
  el.memberName.value = '';
  el.memberSymbolName.value = '';
  el.memberSymbolPath.value = '';
  el.memberPhotoPath.value = '';
  applySymbol('member', null);
  setPreview(el.memberPhotoPreview, '');
  markBad(el.memberNo, false);
  state.editing = null;
  el.memberMode.textContent = 'નવો સભ્ય';
}

async function applyToAll() {
  const cpidOk = el.cpid.value.trim() !== '';
  const slOk = num(el.sarpanchSl.value) !== null;
  markBad(el.cpid, !cpidOk);
  markBad(el.sarpanchSl, !slOk);
  if (!cpidOk || !slOk) {
    toast('ગામ અને સરપંચ ક્રમ નંબર ભરો', 'bad');
    switchView(!cpidOk ? 'village' : 'sarpanch');
    return;
  }
  if (!window.confirm('આ સરપંચ ની વિગત તેના બધા સભ્યો ના રેકોર્ડ માં અપડેટ કરવી છે?')) return;
  try {
    const res = await api('/api/sarpanch/apply-to-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload())
    });
    toast(res.rows + ' રેકોર્ડ અપડેટ થયા', 'ok');
    await loadMemberList();
  } catch (err) {
    toast('અપડેટ ફેલ : ' + err.message, 'bad');
  }
}

function updateContext() {  
  const bits = [];
  let selectedVillageName = '';
  if (el.vill.value && el.vill.selectedIndex > 0) {
    selectedVillageName = el.vill.options[el.vill.selectedIndex].text.trim();
    bits.push(selectedVillageName);
  }
  if (num(el.sarpanchSl.value) !== null) bits.push('સરપંચ ' + num(el.sarpanchSl.value));
  if (num(el.ward.value) !== null) bits.push('વોર્ડ ' + num(el.ward.value));
  if (num(el.memberNo.value) !== null) bits.push('સભ્ય ' + num(el.memberNo.value));
  el.ctxLine.textContent = bits.length ? bits.join('  ·  ') : '—';

  el.badgeVillage.hidden = !el.cpid.value.trim();
  el.badgeSarpanch.hidden = !el.sarpanchName.value.trim();
  el.badgeMember.hidden = !(
    num(el.ward.value) !== null &&
    num(el.memberNo.value) !== null &&
    el.memberName.value.trim()
  );

  syncSelectedVillage(selectedVillageName);
}

/* ------------------------------------------------------------ global search */

let searchTimer = null;

function scheduleGlobalSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runGlobalSearch, 300);
}

async function runGlobalSearch() {
  const q = el.globalSearchInput.value.trim();
  if (q.length < 2) {
    el.searchCount.textContent = 'ઓછામાં ઓછા ૨ અક્ષર લખો';
    el.globalSearchResults.innerHTML =
      '<p class="empty">કોઈ સભ્ય કે સરપંચ ની એન્ટ્રી થઈ છે કે નહીં તે ચકાસવા ઉપર નામ અથવા મોબાઈલ નંબર લખો.</p>';
    return;
  }

  el.searchCount.textContent = 'શોધ ચાલુ છે…';
  try {
    const rows = await api('/api/search?q=' + encodeURIComponent(q));
    el.searchCount.textContent = rows.length + ' રેકોર્ડ મળ્યા';

    if (!rows.length) {
      el.globalSearchResults.innerHTML =
        '<p class="empty">❌ કોઈ રેકોર્ડ મળ્યો નથી — આ નામ/નંબર ની એન્ટ્રી હજુ બાકી છે.</p>';
      return;
    }

    el.globalSearchResults.innerHTML = '';
    rows.forEach((r) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'row';

      const badge = document.createElement('span');
      badge.className = 'step';
      badge.textContent = '✓';
      badge.title = 'સેવ થયેલ છે';

      const main = document.createElement('div');
      main.className = 'row-main';

      const title = document.createElement('b');
      title.textContent =
        `સભ્ય: ${r.memberName || '(નામ નથી)'}  ·  સરપંચ: ${r.sarpanchName || '—'} (ક્રમ ${r.sarpanchSl})`;

      const sub = document.createElement('small');
      sub.textContent =
        `${r.villageName || r.cpid} (${r.talukaName || ''}) · વોર્ડ ${r.wardNo} · સભ્ય ${r.memberNo}` +
        (r.mobile ? ` · મો: ${r.mobile}` : '') +
        (r.memberSymbolName ? ` · નિશાન: ${r.memberSymbolName}` : '');

      main.append(title, sub);

      const tag = document.createElement('span');
      tag.className = 'row-tag';
      tag.textContent = 'ખોલો →';

      btn.append(badge, main, tag);
      btn.addEventListener('click', () => openSearchResult(r));
      el.globalSearchResults.appendChild(btn);
    });
  } catch (err) {
    el.searchCount.textContent = 'ભૂલ';
    toast('શોધવામાં ભૂલ : ' + err.message, 'bad');
  }
}

async function openSearchResult(r) {
  try {
    if (r.distNo != null && String(el.dist.value) !== String(r.distNo)) {
      el.dist.value = r.distNo;
      if (el.dist._syncCombo) el.dist._syncCombo();
      await onDistrict();
    }
    if (r.talukaCode && el.taluka.value !== r.talukaCode) {
      el.taluka.value = r.talukaCode;
      if (el.taluka._syncCombo) el.taluka._syncCombo();
      await onTaluka();
    }
    if (r.cpid && el.vill.value !== r.cpid) {
      el.vill.value = r.cpid;
      if (el.vill._syncCombo) el.vill._syncCombo();
      await onVillage();
    }
    el.sarpanchSl.value = r.sarpanchSl;
    await loadSarpanch(true);
    await loadMember(r.wardNo, r.memberNo);
    toast('રેકોર્ડ લોડ થયો', 'ok');
  } catch (err) {
    toast('રેકોર્ડ ખોલવામાં ભૂલ : ' + err.message, 'bad');
  }
}
/* --------------------------------------------------------------- PDF export */

async function buildReportHtml() {
  const cpid = el.cpid.value.trim();
  const sl = num(el.sarpanchSl.value);
  if (!cpid || sl === null) {
    toast('PDF બનાવવા માટે પહેલા ગામ અને સરપંચ ક્રમ નંબર પસંદ કરો', 'bad');
    return null;
  }

  await loadMemberList();

  const distText = el.dist.selectedIndex > 0 ? el.dist.options[el.dist.selectedIndex].text : '—';
  const talukaText = el.taluka.selectedIndex > 0 ? el.taluka.options[el.taluka.selectedIndex].text : '—';
  const villText = el.vill.selectedIndex > 0 ? el.vill.options[el.vill.selectedIndex].text : cpid;
  const spSym = state.symbol.sp ? symbolImage(state.symbol.sp.id) : localImage(el.spSymbolPath.value.trim());

  const rowsHtml = state.savedMembers.length
    ? state.savedMembers.map((r) => {
        const sym = findSymbol(r.memberSymbolName, r.memberSymbolPath);
        const src = sym ? symbolImage(sym.id) : localImage(r.memberSymbolPath);
        return `<tr>
          <td>વોર્ડ ${r.wardNo}</td>
          <td>${r.memberNo}</td>
          <td><b>${r.memberName || '—'}</b></td>
          <td>${r.memberSymbolName || '—'}</td>
          <td>${src ? `<img src="${src}" alt="" />` : '—'}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="5">કોઈ સભ્ય સેવ થયેલ નથી.</td></tr>';

  el.printReport.innerHTML = `
    <div class="pdf-head">
      <h1>ગ્રામ પંચાયત ચૂંટણી · ઉમેદવાર યાદી (Complete Summary)</h1>
      <div>જિલ્લો: <b>${distText}</b> &nbsp;|&nbsp; તાલુકો: <b>${talukaText}</b> &nbsp;|&nbsp; ગામ: <b>${villText}</b> (${cpid})</div>
      <div>મતદાન બુથ: <b>${el.boothName.value.trim() || '—'}</b></div>
    </div>
    <div class="pdf-box">
      <div>
        <div>સરપંચ ક્રમ નંબર: <b>${sl}</b></div>
        <div style="font-size:13pt; margin:4px 0;">સરપંચ નામ: <b>${el.sarpanchName.value.trim() || '—'}</b></div>
        <div>મોબાઈલ: <b>${el.mobile.value.trim() || '—'}</b> &nbsp;|&nbsp; નિશાન: <b>${el.spSymbolName.value.trim() || '—'}</b></div>
      </div>
      ${spSym ? `<img src="${spSym}" style="width:68px; height:68px; object-fit:contain;" />` : ''}
    </div>
    <table class="pdf-table">
      <thead>
        <tr><th>વોર્ડ</th><th>સભ્ય ક્રમ</th><th>સભ્ય નું નામ</th><th>નિશાન</th><th>ચિહ્ન</th></tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;

  return { villText, sl };
}

async function generateFullPdf() {
  const info = await buildReportHtml();
  if (!info) return;
  setTimeout(() => window.print(), 250);
}

async function downloadFullPdf() {
  const info = await buildReportHtml();
  if (!info) return;

  if (typeof window.html2pdf === 'undefined') {
    toast('Direct PDF લાઈબ્રેરી લોડ થઈ નથી — પ્રિન્ટ વિન્ડો ખોલીએ છીએ', '');
    setTimeout(() => window.print(), 250);
    return;
  }

  el.pdfDownloadBtn.disabled = true;
  const origText = el.pdfDownloadBtn.textContent;
  el.pdfDownloadBtn.textContent = 'PDF બને છે…';

  // Temporarily render #printReport offscreen so html2pdf captures all images cleanly
  const clone = el.printReport.cloneNode(true);
  clone.style.display = 'block';
  clone.style.background = '#ffffff';
  clone.style.color = '#000000';
  clone.style.padding = '16px';
  clone.style.width = '760px';

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-9999px';
  host.style.top = '0';
  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    const fileName = `Umedwar_${info.villText}_Sl_${info.sl}.pdf`.replace(/\s+/g, '_');
    await window
      .html2pdf()
      .set({
        margin: 10,
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      })
      .from(clone)
      .save();
    toast('PDF ડાઉનલોડ થઈ ગઈ : ' + fileName, 'ok');
  } catch (err) {
    toast('PDF ડાઉનલોડ ભૂલ : ' + err.message, 'bad');
  } finally {
    host.remove();
    el.pdfDownloadBtn.disabled = false;
    el.pdfDownloadBtn.textContent = origText;
  }
}

/* ------------------------------------------------------------------ events */

function switchView(view) {
  document.querySelectorAll('[data-view]').forEach((sec) => {
    sec.hidden = sec.dataset.view !== view;
  });
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === view);
  });
  fitSlipCandidateNames();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

const SLIP_STORAGE_KEY = 'gp_custom_slip_tpl_v1';
let loadedVoters = [];
let currentRenderedVoters = [];

function getSlipTemplate() {
  return {
    title: el.slipTitle.value.trim(),
    panelName: el.slipPanelName.value.trim(),
    slogan: el.slipSlogan.value.trim(),
    appeal: el.slipAppeal.value.trim(),
    pollTime: el.slipPollTime.value.trim(),
    publisher: el.slipPublisher.value.trim(),
    bgColor: el.slipBgColor.value || '#24195e',
    layoutType: document.getElementById('slipLayoutType')?.value || 'classic'
  };
}

function loadSavedSlipTemplate() {
  try {
    const t = JSON.parse(localStorage.getItem(SLIP_STORAGE_KEY) || '{}');
    if (t.title) el.slipTitle.value = t.title;
    if (t.panelName) el.slipPanelName.value = t.panelName;
    if (t.slogan) el.slipSlogan.value = t.slogan;
    if (t.appeal) el.slipAppeal.value = t.appeal;
    if (t.pollTime) el.slipPollTime.value = t.pollTime;
    if (t.publisher) el.slipPublisher.value = t.publisher;
    if (t.bgColor) el.slipBgColor.value = t.bgColor;
    if (t.layoutType && el.slipLayoutType) el.slipLayoutType.value = t.layoutType;
  } catch (e) {}
}

function saveSlipTemplate() {
  localStorage.setItem(SLIP_STORAGE_KEY, JSON.stringify(getSlipTemplate()));
  renderCustomSlipPreview();
  toast('કસ્ટમ સ્લિપ ડિઝાઇન સેવ થઈ ગઈ', 'ok');
}

let slipOverridePhoto = '';
let slipGamRightImg = localStorage.getItem('gp_slip_gam_right') || '';
let slipOverrideSymbol = '';
let slipOverrideSymbolName = '';
let slipOverrideVoteImg = '';

const DEFAULT_EVM_VOTE_SVG = `data:image/svg+xml;utf8,` + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 82">
  <defs>
    <linearGradient id="evmPanel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f8fafc"/>
      <stop offset="100%" stop-color="#cbd5e1"/>
    </linearGradient>
    <radialGradient id="btnRed" cx="38%" cy="32%" r="65%">
      <stop offset="0%" stop-color="#ff6b6b"/>
      <stop offset="55%" stop-color="#dc2626"/>
      <stop offset="100%" stop-color="#7f1d1d"/>
    </radialGradient>
    <linearGradient id="skinGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fbd3b4"/>
      <stop offset="65%" stop-color="#eab086"/>
      <stop offset="100%" stop-color="#c98557"/>
    </linearGradient>
  </defs>

  <!-- EVM Unit Housing -->
  <rect x="4" y="8" width="66" height="66" rx="10" fill="url(#evmPanel)" stroke="#475569" stroke-width="2"/>
  <rect x="9" y="13" width="56" height="56" rx="7" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1"/>

  <!-- Green Ready LED on EVM -->
  <circle cx="17" cy="21" r="3.5" fill="#16a34a" stroke="#14532d" stroke-width="1"/>
  <circle cx="16" cy="20" r="1.2" fill="#bbf7d0"/>

  <!-- Press Ripple Rings -->
  <circle cx="38" cy="41" r="23" fill="none" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="3 3" opacity="0.75"/>
  <circle cx="38" cy="41" r="19.5" fill="none" stroke="#dc2626" stroke-width="1" opacity="0.45"/>

  <!-- 3D EVM Push Button -->
  <circle cx="38" cy="42" r="16.5" fill="#991b1b"/>
  <circle cx="38" cy="40" r="15.5" fill="url(#btnRed)" stroke="#7f1d1d" stroke-width="1.2"/>
  <ellipse cx="33" cy="34" rx="6" ry="3" fill="#ffffff" opacity="0.35" transform="rotate(-20 33 34)"/>

  <!-- Realistic Hand & Index Finger Pressing Button -->
  <g>
    <!-- Curled lower fingers -->
    <rect x="74" y="45" width="26" height="9" rx="4.5" fill="#d99b72" stroke="#6b3410" stroke-width="1.6"/>
    <rect x="76" y="53" width="24" height="8.5" rx="4.2" fill="#cf8d63" stroke="#6b3410" stroke-width="1.6"/>
    <rect x="79" y="60.5" width="20" height="7.5" rx="3.8" fill="#c27d52" stroke="#6b3410" stroke-width="1.6"/>

    <!-- Main Hand & Extended Index Finger -->
    <path d="M114 25 L92 25 C86 25 81 28 77 32 L45 32 C39.5 32 36 35.5 36 40 C36 44.5 39.5 48 45 48 L75 48 C77 54 83 58 91 58 L114 58 Z"
          fill="url(#skinGrad)" stroke="#6b3410" stroke-width="2" stroke-linejoin="round"/>

    <!-- Thumb tucked cleanly -->
    <path d="M88 26 C79 23 72 26 71 31 C75 32 82 32 88 30"
          fill="#eab086" stroke="#6b3410" stroke-width="1.6" stroke-linecap="round"/>

    <!-- Fingernail -->
    <path d="M40 36.5 C40 34.5 43 34 46.5 34.5 L46.5 45.5 C43 46 40 45.5 40 43.5 Z"
          fill="#fff1e6" stroke="#b47b56" stroke-width="1"/>

    <!-- Knuckle creases -->
    <path d="M57 35.5 Q58.5 40 57 44.5 M68 35 Q69.5 40 68 45"
          fill="none" stroke="#8c4a20" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>

    <!-- Shirt Cuff -->
    <rect x="111" y="21" width="15" height="41" rx="3" fill="#1e3a8a" stroke="#0f172a" stroke-width="1.8"/>
    <circle cx="117" cy="54" r="2" fill="#e2e8f0"/>
  </g>
</svg>`);

function toGujDigits(val) {
  const guj = ['૦', '૧', '૨', '૩', '૪', '૫', '૬', '૭', '૮', '૯'];
  return String(val ?? '').replace(/\d/g, (d) => guj[Number(d)]);
}

function resolveWardMemberForSlip(wardNo) {
  const wNum = num(wardNo);
  const saved = wNum !== null
    ? state.savedMembers.find((r) => r.wardNo === wNum)
    : null;

  // If a saved member exists for this voter's ward (and isn't currently overridden in form), use it
  if (saved && (!state.editing || state.editing.ward !== wNum)) {
    const sym = findSymbol(saved.memberSymbolName, saved.memberSymbolPath);
    return {
      sl: String(saved.memberNo || '01').padStart(2, '0'),
      name: saved.memberName || 'સભ્ય નું નામ',
      symName: saved.memberSymbolName || 'નિશાન',
      symSrc: sym ? symbolImage(sym.id) : localImage(saved.memberSymbolPath),
      photoSrc: localImage(saved.memberPhotoPath)
    };
  }

  return {
    sl: String(el.memberNo.value || '01').padStart(2, '0'),
    name: el.memberName.value.trim() || 'સભ્ય નું નામ',
    symName: el.memberSymbolName.value.trim() || 'નિશાન',
    symSrc: state.symbol.member
      ? symbolImage(state.symbol.member.id)
      : localImage(el.memberSymbolPath.value.trim()),
    photoSrc: localImage(el.memberPhotoPath.value.trim())
  };
}

function buildSingleSlipHtml(voter, idx = 0, isPreview = false) {
  const tpl = getSlipTemplate();
  const layoutType = tpl.layoutType || 'classic';

  // Sarpanch details
  const spSl = String(el.sarpanchSl.value || '01').padStart(2, '0');
  const spName = el.sarpanchName.value.trim() || 'સરપંચ નું નામ';
  const spSymName = el.spSymbolName.value.trim() || 'નિશાન';
  const spSymSrc = state.symbol.sp
    ? symbolImage(state.symbol.sp.id)
    : localImage(el.spSymbolPath.value.trim());
  const spPhotoSrc = localImage(el.spPhotoPath.value.trim());

  // Ward Sabhya details (auto-matched to voter's wardNo when saved)
  const mem = resolveWardMemberForSlip(voter.wardNo);

  const booth = voter.booth || el.boothName.value.trim() || 'પ્રાથમિક શાળા';
  const relDisplay = voter.relName || '-';
  const wardDisplay = voter.wardNo || el.ward.value || '—';

  const actionBar = isPreview
    ? ''
    : `
      <div class="vslip-actions">
        <button type="button" onclick="downloadOneSlip(${idx})">📥 Download</button>
        <div class="share-menu-wrap">
          <button type="button" onclick="toggleOneSlipShare(event, ${idx})">🔗 Share ▾</button>
          <div class="share-dropdown vslip-share-menu" id="vslip-share-${idx}" hidden>
            <button type="button" onclick="shareOneSlip(${idx}, 'whatsapp')">💬 WhatsApp</button>
            <button type="button" onclick="shareOneSlip(${idx}, 'email')">✉️ Email</button>
            <button type="button" onclick="shareOneSlip(${idx}, 'native')">📲 Other Apps</button>
          </div>
        </div>
      </div>`;

  // =========================================================================
  // NEW NAVY LAYOUTS: 'combo' | 'sarpanch' | 'sabhya'
  // =========================================================================
  if (layoutType !== 'classic') {
    const showSarpanch = layoutType === 'combo' || layoutType === 'sarpanch';
    const showSabhya = layoutType === 'combo' || layoutType === 'sabhya';
    
   const showGam = (document.querySelector('input[name="slipShowGam"]:checked')?.value || 'yes') !== 'no';
    const showLogo = (document.querySelector('input[name="slipShowLogo"]:checked')?.value || 'yes') !== 'no';
    const selectedVillLabel = el.vill && el.vill.selectedIndex > 0
      ? el.vill.options[el.vill.selectedIndex].text.trim()
      : '';
    const gamDisplayName = (el.slipGamName?.value || '').trim() || selectedVillLabel;
    const hasRightGam = Boolean(slipGamRightImg);

    const gridCols = showGam && showLogo
      ? '120px 1fr 94px'
      : showGam
        ? '120px 1fr'
        : showLogo
          ? '1fr 94px'
          : '1fr';

    const modeClass = showGam && showLogo
      ? 'both-side'
      : showGam
        ? 'only-gam'
        : showLogo
          ? 'only-logo'
          : 'no-side';

    const isExpanded = !showGam || !showLogo;
    const isFullWidth = !showGam && !showLogo;

    const titleSize = isFullWidth ? '27px' : isExpanded ? '22px' : '16.5px';
    const sub1Size = isFullWidth ? '38px' : isExpanded ? '31px' : '23px';
    const sub2Size = isFullWidth ? '20px' : isExpanded ? '16.5px' : '13px';
    const sub2Width = isFullWidth ? 'width:92%; max-width:92%; box-sizing:border-box;' : isExpanded ? 'width:94%; max-width:94%; box-sizing:border-box;' : '';
    const sub2Pad = isFullWidth ? '7px 24px' : isExpanded ? '6px 20px' : '4px 16px';

    const leftGamHtml = showGam
      ? `<div class="vslip-gam-name-box" style="min-height:78px; padding:6px 8px; border-radius:10px; border:2px solid #facc15; background:rgba(255,255,255,0.1); display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; line-height:1.25;">
           <span style="font-size:12px; font-weight:700; color:#facc15; margin-bottom:2px;">ગામ</span>
           <b style="font-size:15px; font-weight:800; color:#ffffff;">${gamDisplayName || 'ગામ નું નામ'}</b>
         </div>`
      : '';

    const rightLogoHtml = showLogo
   ? `<div class="vslip-gam-box" style="width:86px; height:86px; border-radius:50%; border:3px solid #facc15; background:#ffffff; overflow:hidden; display:flex; align-items:center; justify-content:center; margin:0 auto;">
        ${hasRightGam ? `<img src="${slipGamRightImg}" alt="" style="width:100%; height:100%; object-fit:contain; display:block;" />` : `<span style="font-size:11px; font-weight:700; color:#111827;">ગામ લોગો</span>`}
      </div>`
   : '';

    const navyHeadHtml = `
      <div class="vslip-navy-head ${modeClass}" style="display:grid; grid-template-columns:${gridCols}; align-items:center; gap:10px; padding:10px 14px;">
        ${leftGamHtml}
        <div class="vslip-navy-head-center" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          <div class="vslip-navy-title" style="font-size:${titleSize}; font-weight:800; color:#facc15; line-height:1.2;">${tpl.title}</div>
          <div class="vslip-navy-sub1" style="font-size:${sub1Size}; font-weight:800; color:#ffffff; line-height:1.2; margin-top:4px;">${tpl.panelName}</div>
          <div class="vslip-navy-sub2" style="display:inline-block; ${sub2Width} background:#facc15; color:#111827; font-size:${sub2Size}; font-weight:800; padding:${sub2Pad}; border-radius:999px; margin-top:7px;">${tpl.slogan}</div>
        </div>
        ${rightLogoHtml}
      </div>
    `;

    const navyVoterHtml = `
      <div class="vslip-navy-vtop">
        <div>ક્રં. : <span class="vslip-srbox">${voter.slNo}</span> &nbsp;&nbsp; વોર્ડ / ભાગ નં. : <b>${wardDisplay}</b></div>
        <div>${voter.epicNo || ''}</div>
      </div>
      <div>મતદાર નું નામ : <b>${voter.name || '—'}</b></div>
      <div>પિતા / પતિ નું નામ : ${relDisplay}</div>
      <div>ઘર નંબર : ${voter.houseNo || '00'} &nbsp; ઉંમર : ${voter.age || '—'} &nbsp; જાતિ : ${voter.gender || '—'}</div>
      <div>મતદાન મથક : ${booth}</div>
    `;

    const sarpanchRowHtml = showSarpanch
      ? `
        <div class="vslip-navy-grid">
          <div class="vslip-navy-th">ક્રમાંક</div>
          <div class="vslip-navy-th">ફોટો</div>
          <div class="vslip-navy-th">સરપંચના ઉમેદવાર</div>
          <div class="vslip-navy-th">નિશાન</div>

          <div class="vslip-navy-td vslip-navy-sl">${toGujDigits(Number(spSl) || spSl)}</div>
          <div class="vslip-navy-td">
            ${spPhotoSrc ? `<img class="vslip-navy-photo" src="${spPhotoSrc}" alt="" />` : `<div class="vslip-navy-nophoto"></div>`}
          </div>
          <div class="vslip-navy-td vslip-navy-name"><span>${spName}</span></div>
          <div class="vslip-navy-td vslip-navy-sym">
            ${spSymSrc ? `<img src="${spSymSrc}" alt="${spSymName}" />` : '—'}
          </div>
        </div>`
      : '';

    const sabhyaRowHtml = showSabhya
      ? `
        <div class="vslip-navy-grid">
          <div class="vslip-navy-th">ક્રમાંક</div>
          <div class="vslip-navy-th">ફોટો</div>
          <div class="vslip-navy-th">સભ્ય ઉમેદવાર વોર્ડ નં. ${toGujDigits(wardDisplay)}</div>
          <div class="vslip-navy-th">નિશાન</div>

          <div class="vslip-navy-td vslip-navy-sl">${toGujDigits(Number(mem.sl) || mem.sl)}</div>
          <div class="vslip-navy-td">
            ${mem.photoSrc ? `<img class="vslip-navy-photo" src="${mem.photoSrc}" alt="" />` : `<div class="vslip-navy-nophoto"></div>`}
          </div>
          <div class="vslip-navy-td vslip-navy-name"><span>${mem.name}</span></div>
          <div class="vslip-navy-td vslip-navy-sym">
            ${mem.symSrc ? `<img src="${mem.symSrc}" alt="${mem.symName}" />` : '—'}
          </div>
        </div>`
      : '';

    return `
      <div class="vslip vslip-navy" id="vslip-${idx}" style="--slip-bg:${tpl.bgColor};">
        ${navyHeadHtml}

        ${sarpanchRowHtml}
        ${sabhyaRowHtml}

        <div class="vslip-navy-voter" style="min-height:115px;">${layoutType === 'sabhya' ? navyVoterHtml : ''}</div>
        <div class="vslip-navy-foot">${tpl.pollTime}</div>
        ${actionBar}
      </div>
    `;
  }

  // =========================================================================
  // EXISTING CLASSIC LAYOUT (100% UNCHANGED)
  // =========================================================================
  const isMember = Boolean(state.editing);
  const candSl = isMember ? mem.sl : spSl;
  const candName = isMember ? mem.name : spName;
  const symName = slipOverrideSymbolName || (isMember ? mem.symName : spSymName);
  const symSrc = slipOverrideSymbol || (isMember ? mem.symSrc : spSymSrc);
  const photoSrc = slipOverridePhoto || (isMember ? mem.photoSrc : spPhotoSrc);

  return `
    <div class="vslip" id="vslip-${idx}" style="--slip-bg:${tpl.bgColor};">
      <div class="vslip-top">
        <div class="vslip-title">${tpl.title}</div>
        <div class="vslip-hero">
          <div>
            ${photoSrc ? `<img class="vslip-photo" src="${photoSrc}" alt="" />` : `<div class="vslip-photo" style="display:flex;align-items:center;justify-content:center;color:#555;font-size:11px;">ફોટો</div>`}
          </div>
          <div class="vslip-center">
            <div class="vslip-panel">${tpl.panelName}</div>
            <div class="vslip-slogan">${tpl.slogan}</div>
          </div>
          <div>
            <div class="vslip-sym-badge">
              ${symSrc ? `<img src="${symSrc}" alt="" />` : ''}
              <span>${symName}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="vslip-ballot">
        <div class="vslip-bhead">ક્રમ નં.</div>
        <div class="vslip-bhead">${tpl.appeal}</div>
        <div class="vslip-bhead">નિશાન</div>
        <div class="vslip-bhead">મત (Vote)</div>
        <div class="vslip-cell vslip-sl">${candSl}</div>
        <div class="vslip-cell vslip-cname"><span>${candName}</span></div>
        <div class="vslip-cell vslip-sym-cell">${symSrc ? `<img class="vslip-mini-sym" src="${symSrc}" alt="" />` : '—'}</div>
        <div class="vslip-cell vslip-vote-cell">
          <img class="vslip-vote-custom-img" src="${DEFAULT_EVM_VOTE_SVG}" alt="Vote" />
        </div>
      </div>

      <div class="vslip-pub">
        <span>પ્રત : ૫૦૦૦</span>
        <span>${tpl.publisher}</span>
      </div>

      <div class="vslip-cut"><span>✂️ મતદાન મથક પર સ્લિપ લઈ જતા પહેલા અહીંથી ફાડી લો</span></div>

      <div class="vslip-voter">
        <div class="vslip-vtop">
          <div>ક્રં. : <span class="vslip-srbox">${voter.slNo}</span> &nbsp;&nbsp; વોર્ડ / ભાગ નં. : <b>${voter.wardNo || '—'}</b></div>
          <div>${voter.epicNo || ''}</div>
        </div>
        <div>મતદાર નું નામ : <b>${voter.name || '—'}</b></div>
        <div>પિતા / પતિ નું નામ : ${relDisplay}</div>
        <div>ઘર નંબર : ${voter.houseNo || '00'} &nbsp; ઉંમર : ${voter.age || '—'} &nbsp; જાતિ : ${voter.gender || '—'}</div>
        <div>મતદાન મથક : ${booth}</div>
      </div>

      <div class="vslip-foot">${tpl.pollTime}</div>
      ${actionBar}
    </div>
  `;
}

let page5Voted = false;

function getRealSlipCandidateData() {
  const mode = document.getElementById('slipCandidateMode')?.value || 'sarpanch';
  const booth = document.getElementById('boothName')?.value.trim() || '';

  if (mode === 'member') {
    return {
      slNo: document.getElementById('memberNo')?.value.trim() || '1',
      candidateName: document.getElementById('memberName')?.value.trim() || '',
      symbolName: document.getElementById('memberSymbolName')?.value.trim() || '',
      symbolImg: document.getElementById('memberSymbolPreview')?.src || '',
      photoImg: document.getElementById('memberPhotoPreview')?.src || '',
      booth
    };
  }

  return {
    slNo: document.getElementById('sarpanchSl')?.value.trim() || '1',
    candidateName: document.getElementById('sarpanchName')?.value.trim() || '',
    symbolName: document.getElementById('spSymbolName')?.value.trim() || '',
    symbolImg: document.getElementById('spSymbolPreview')?.src || '',
    photoImg: document.getElementById('spPhotoPreview')?.src || '',
    booth
  };
}

function getPage5VoterData() {
  const realSample = loadedVoters && loadedVoters.length ? loadedVoters[0] : null;
  return {
    slNo: realSample?.slNo || '1',
    wardNo: realSample?.wardNo || document.getElementById('ward')?.value || '1',
    epicNo: realSample?.epicNo || '',
    name: realSample?.name || '',
    relName: document.getElementById('slipRelName')?.value.trim() || realSample?.relName || '',
    houseNo: document.getElementById('slipHouseNo')?.value.trim() !== '00'
      ? document.getElementById('slipHouseNo')?.value.trim()
      : (realSample?.houseNo || '00'),
    age: document.getElementById('slipAge')?.value.trim() !== '00'
      ? document.getElementById('slipAge')?.value.trim()
      : (realSample?.age || ''),
    gender: realSample?.gender || document.getElementById('slipGender')?.value || '',
    booth: document.getElementById('boothName')?.value.trim() || '',
    voted: page5Voted
  };
}

function renderCustomSlipPreview() {
  if (!el.customSlipPreview) return;
  el.customSlipPreview.innerHTML = buildSingleSlipHtml(getPage5VoterData(), 0, true);
  fitSlipCandidateNames(el.customSlipPreview);
}

function fitSlipCandidateNames(root = document) {
  const run = () => {
    root.querySelectorAll('.vslip').forEach((slip) => {
      const pageTable = slip.closest('.slip-page-table');
      const isTwoCol = Boolean(pageTable && !pageTable.classList.contains('per-2'));
      const isCompact6or8 = Boolean(pageTable && (pageTable.classList.contains('per-6') || pageTable.classList.contains('per-8')));

      // 1. Classic layout serial & name
      const slBox = slip.querySelector('.vslip-sl');
      if (slBox) {
        slBox.style.setProperty('font-size', isTwoCol ? '30px' : '42px', 'important');
      }
      const box = slip.querySelector('.vslip-cname');
      if (box) {
        const span = box.querySelector('span') || box;
        const avail = box.clientWidth - 14;
        if (avail > 0) {
          let size = isTwoCol ? 34 : 48;
          box.style.setProperty('font-size', size + 'px', 'important');
          while (span.offsetWidth > avail && size > 12) {
            size -= 0.5;
            box.style.setProperty('font-size', size + 'px', 'important');
          }
        }
      }

      // 2. Navy layout (combo / sarpanch / sabhya) names
      slip.querySelectorAll('.vslip-navy-name').forEach((nameCell) => {
        const span = nameCell.querySelector('span') || nameCell;
        const avail = nameCell.clientWidth - 12;
        if (avail <= 0) return;

        let maxSize = isCompact6or8 ? 22 : isTwoCol ? 28 : 40;
        let size = maxSize;
        nameCell.style.setProperty('font-size', size + 'px', 'important');
        while (span.scrollWidth > avail && size > 11) {
          size -= 0.5;
          nameCell.style.setProperty('font-size', size + 'px', 'important');
        }
      });
    });
  };
  run();
  requestAnimationFrame(run);
}

let voterSearchIndex = {
  epicMap: new Map(),
  slMap: new Map(),
  wardMap: new Map(),
  prefixMap: new Map(),
  haystack: []
};

function buildVoterSearchIndex(voters) {
  const epicMap = new Map();
  const slMap = new Map();
  const wardMap = new Map();
  const prefixMap = new Map();
  const haystack = new Array(voters.length);

  for (let i = 0; i < voters.length; i++) {
    const v = voters[i];

    const epic = (v.epicNo || '').trim().toUpperCase();
    if (epic) epicMap.set(epic, i);

    const sl = String(v.slNo || '').trim();
    if (sl) {
      if (!slMap.has(sl)) slMap.set(sl, []);
      slMap.get(sl).push(i);
    }

    const ward = String(v.wardNo || '').trim();
    if (ward) {
      if (!wardMap.has(ward)) wardMap.set(ward, []);
      wardMap.get(ward).push(i);
    }

    const fullText = `${v.name || ''} ${v.relName || ''} ${epic} ${v.houseNo || ''}`
      .toLowerCase()
      .trim();
    haystack[i] = fullText;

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

  let candidateIndices = null;
  if (wardFilter && voterSearchIndex.wardMap.has(wardFilter)) {
    candidateIndices = voterSearchIndex.wardMap.get(wardFilter);
  }

  if (!q) {
    return candidateIndices ? candidateIndices.map((idx) => voters[idx]) : voters;
  }

  const upperQ = q.toUpperCase();
  if (voterSearchIndex.epicMap.has(upperQ)) {
    const idx = voterSearchIndex.epicMap.get(upperQ);
    if (!wardFilter || String(voters[idx].wardNo) === wardFilter) {
      return [voters[idx]];
    }
  }

  if (/^\d+$/.test(q) && voterSearchIndex.slMap.has(q)) {
    const matches = voterSearchIndex.slMap
      .get(q)
      .filter((idx) => !wardFilter || String(voters[idx].wardNo) === wardFilter)
      .map((idx) => voters[idx]);
    if (matches.length) return matches;
  }

  const terms = q.split(/\s+/).filter(Boolean);
  let pool = candidateIndices;

  for (const term of terms) {
    if (term.length >= 2) {
      const bucket = voterSearchIndex.prefixMap.get(term.slice(0, 2));
      if (!bucket) return [];
      if (!pool) {
        pool = Array.from(bucket);
      } else {
        pool = pool.filter((idx) => bucket.has(idx));
      }
    }
  }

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
    for (let i = 0; i < voters.length; i++) {
      if (voterSearchIndex.haystack[i].includes(q)) results.push(voters[i]);
    }
  }

  return results;
}

async function loadVotersForSlip() {
  const cpid = el.cpid.value.trim();
  if (!cpid) return toast('પહેલા Step 1 માં ગામ પસંદ કરો', 'bad');

  const prevWard = el.printSlipWard.value;
  el.printSlipWard.innerHTML = '<option value="">બધા વોર્ડ (All Wards)</option>';
  state.wards.forEach((w) => {
    const opt = document.createElement('option');
    opt.value = w.ward;
    opt.textContent = 'વોર્ડ ' + w.ward + (w.name ? ' · ' + w.name : '');
    el.printSlipWard.appendChild(opt);
  });
  el.printSlipWard.value = prevWard;

  el.slipPrintSheet.innerHTML = '<p class="empty">મતદારો લોડ થઈ રહ્યા છે…</p>';
  try {
    const wardParam = el.printSlipWard.value ? '&ward=' + encodeURIComponent(el.printSlipWard.value) : '';
    const res = await api('/api/voters?cpid=' + encodeURIComponent(cpid) + wardParam);
    loadedVoters = Array.isArray(res) ? res : (res.voters || []);
    buildVoterSearchIndex(loadedVoters);
    slipBatchOffset = 0;
    renderPrintSlips();
  } catch (err) {
    el.slipPrintSheet.innerHTML = '<p class="empty">મતદાર ડેટા લોડ થયો નથી : ' + err.message + '</p>';
  }
}

function applyPrintPageSize() {
  const size = (document.getElementById('printPaperSize')?.value || 'a4').toUpperCase();
  let styleTag = document.getElementById('dynamic-print-page-size');
  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.id = 'dynamic-print-page-size';
    document.head.appendChild(styleTag);
  }
  styleTag.textContent = `@media print { @page { size: ${size} portrait; margin: 5mm; } }`;
}

let slipBatchOffset = 0;
function renderPrintSlips() {
  const q = (el.printSlipSearch.value || '').trim().toLowerCase();
  const MAX_RENDER_SLIPS = 1000;
  const limit = Math.min(parseInt(el.printSlipLimit.value, 10) || 200, MAX_RENDER_SLIPS);
  const fromSr = parseInt(document.getElementById('printSlipFrom')?.value, 10) || null;
  const toSr = parseInt(document.getElementById('printSlipTo')?.value, 10) || null;
  const perPage = parseInt(document.getElementById('printSlipsPerPage')?.value, 10) || 6;
  const paperSize = (document.getElementById('printPaperSize')?.value || 'a4').toLowerCase();
  const page5Data = getPage5VoterData();

  applyPrintPageSize();

  let filtered = searchVotersFast(loadedVoters, el.printSlipSearch.value);
  if (fromSr !== null || toSr !== null) {
    filtered = filtered.filter((v) => {
      const sr = Number(v.slNo) || 0;
      if (fromSr !== null && sr < fromSr) return false;
      if (toSr !== null && sr > toSr) return false;
      return true;
    });
  }
  
  const batchInfo = document.getElementById('slipBatchInfo');
  const batchSelect = document.getElementById('printSlipBatchSelect');

  if (!filtered.length) {
    currentRenderedVoters = [];
    if (batchInfo) batchInfo.textContent = '0 / 0';
    if (batchSelect) batchSelect.innerHTML = '<option value="0">0 / 0</option>';
    el.slipPrintSheet.innerHTML = '<p class="empty">કોઈ મતદાર મળ્યા નથી.</p>';
    return;
  }

  if (slipBatchOffset >= filtered.length) slipBatchOffset = 0;

  // Populate Jump-to-Batch dropdown for all 71,000+ records
  if (batchSelect) {
    if (fromSr !== null || toSr !== null) {
      batchSelect.innerHTML = `<option value="0">1 - ${filtered.length.toLocaleString('en-IN')}</option>`;
    } else {
      const totalBatches = Math.ceil(filtered.length / limit);
      const opts = [];
      for (let b = 0; b < totalBatches; b++) {
        const start = b * limit;
        const end = Math.min(start + limit, filtered.length);
        const sel = start === slipBatchOffset ? 'selected' : '';
        opts.push(
          `<option value="${start}" ${sel}>બેચ ${b + 1} : ${(start + 1).toLocaleString('en-IN')} - ${end.toLocaleString('en-IN')}</option>`
        );
      }
      batchSelect.innerHTML = opts.join('');
    }
  }

 const sliceStart = slipBatchOffset;
const sliceEnd = Math.min(sliceStart + limit, filtered.length);

  if (batchInfo) {
    batchInfo.textContent = `${(sliceStart + 1).toLocaleString('en-IN')} - ${Math.min(sliceEnd, filtered.length).toLocaleString('en-IN')} (કુલ: ${filtered.length.toLocaleString('en-IN')})`;
  }

  currentRenderedVoters = filtered.slice(sliceStart, sliceEnd).map((v) => ({
    ...v,
    booth: v.booth || page5Data.booth || document.getElementById('boothName')?.value.trim() || '',
    voted: page5Voted
  }));

 const cols = perPage === 2 ? 1 : 2;
  const totalPages = Math.ceil(currentRenderedVoters.length / perPage);
  const pagesHtml = [];

  for (let p = 0; p < currentRenderedVoters.length; p += perPage) {
    const pageNum = Math.floor(p / perPage) + 1;
    const pageSlips = currentRenderedVoters.slice(p, p + perPage);
    let rowsHtml = '';

    for (let r = 0; r < pageSlips.length; r += cols) {
      if (cols === 1) {
        const singleSlip = buildSingleSlipHtml(pageSlips[r], p + r, false);
        rowsHtml += `<tr><td class="slip-grid-cell">${singleSlip}</td></tr>`;
      } else {
        const leftSlip = buildSingleSlipHtml(pageSlips[r], p + r, false);
        const rightSlip = pageSlips[r + 1]
          ? buildSingleSlipHtml(pageSlips[r + 1], p + r + 1, false)
          : '';
        rowsHtml += `<tr><td class="slip-grid-cell">${leftSlip}</td><td class="slip-grid-cell">${rightSlip}</td></tr>`;
      }
    }

    pagesHtml.push(`
      <div class="a4-sheet-page" id="a4-page-${pageNum}">
        <table class="slip-page-table per-${perPage} size-${paperSize}">
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="a4-page-footer">
          <span>${el.slipTitle?.value.trim() || ''}</span>
          <span>A4 પેજ ${pageNum} / ${totalPages} &nbsp;(સ્લિપ ${p + 1} - ${p + pageSlips.length})</span>
        </div>
      </div>
    `);
  }

  const pageOptions = Array.from({ length: totalPages }, (_, i) =>
    `<option value="${i + 1}">A4 પેજ ${i + 1} / ${totalPages}</option>`
  ).join('');

  const pagerBarHtml = `
    <div class="a4-pager-bar">
      <span>કુલ <b>${totalPages}</b> A4 પેજ (${currentRenderedVoters.length} સ્લિપ · ${perPage} સ્લિપ/પેજ)</span>
      <div style="display:flex; gap:6px; align-items:center;">
        <button type="button" class="btn btn-sm" onclick="jumpA4Page(-1)">▲ પાછળનું પેજ</button>
       <select id="a4PageJumpSelect" onchange="goToA4Page(this.value)" style="padding:6px 30px 6px 12px; min-width:135px; border-radius:8px; font-weight:600;">
          ${pageOptions}
        </select>
        <button type="button" class="btn btn-sm" onclick="jumpA4Page(1)">આગળનું પેજ ▼</button>
      </div>
    </div>
  `;

  el.slipPrintSheet.innerHTML = pagerBarHtml + pagesHtml.join('');
  fitSlipCandidateNames(el.slipPrintSheet);
}

window.goToA4Page = function (pageNum) {
  const target = document.getElementById('a4-page-' + pageNum);
  if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

window.jumpA4Page = function (delta) {
  const sel = document.getElementById('a4PageJumpSelect');
  if (!sel) return;
  const next = Math.min(Math.max(1, parseInt(sel.value, 10) + delta), sel.options.length);
  sel.value = String(next);
  window.goToA4Page(next);
};

window.togglePreviewVote = function () {
  page5Voted = !page5Voted;
  renderCustomSlipPreview();
  if (loadedVoters.length) renderPrintSlips();
};

window.toggleSlipVote = function (idx) {
  const voter = currentRenderedVoters[idx];
  if (!voter) return;
  voter.voted = !voter.voted;
  renderPrintSlips();
};

function formatSlipShareText(voter) {
  const tpl = getSlipTemplate();
  const isMember = Boolean(state.editing);
  const candSl = isMember ? (el.memberNo.value || '01') : (el.sarpanchSl.value || '01');
  const candName = isMember ? el.memberName.value.trim() : el.sarpanchName.value.trim();
  const symName = isMember ? el.memberSymbolName.value.trim() : el.spSymbolName.value.trim();
  const booth = el.boothName.value.trim() || 'પ્રાથમિક શાળા';

  return [
    `*${tpl.title}*`,
    tpl.panelName,
    `------------------`,
    `મતદાર : *${voter.name}*`,
    `ક્રમ નં. : ${voter.slNo} | વોર્ડ : ${voter.wardNo || '—'}`,
    voter.epicNo ? `EPIC નં. : ${voter.epicNo}` : '',
    `મ. કેન્દ્ર : ${booth}`,
    `------------------`,
    `ઉમેદવાર : *${candName}* (ક્રમ: ${candSl})`,
    `નિશાન : *${symName}*`,
    tpl.pollTime
  ].filter(Boolean).join('\n');
}

function applySlipColorToClone(clone, slipColor) {
  clone.style.setProperty('--slip-bg', slipColor);
  clone.style.setProperty('border-color', slipColor, 'important');
  clone.style.setProperty('background', '#ffffff', 'important');
  clone.style.setProperty('color', '#111827', 'important');

  // Apply chosen color to all header, footer, and table-head bars in both Classic & Navy layouts
  clone
    .querySelectorAll('.vslip-top, .vslip-foot, .vslip-bhead, .vslip-navy-head, .vslip-navy-foot, .vslip-navy-th')
    .forEach((bar) => {
      bar.style.setProperty('background', slipColor, 'important');
      bar.style.setProperty('background-color', slipColor, 'important');
      bar.style.setProperty('color', '#ffffff', 'important');
    });
}

window.downloadOneSlip = async function (idx) {
  const card = document.getElementById('vslip-' + idx);
  const voter = currentRenderedVoters[idx];
  if (!card || !voter) return;

  const clone = card.cloneNode(true);
  const actions = clone.querySelector('.vslip-actions');
  if (actions) actions.remove();
 const tpl = getSlipTemplate();
  const slipColor = tpl.bgColor || '#24195e';
  clone.style.cssText = `width:700px; max-width:700px; margin:0; box-sizing:border-box;`;
  applySlipColorToClone(clone, slipColor);
  clone.querySelectorAll('.vslip-top, .vslip-foot, .vslip-navy-head, .vslip-navy-foot').forEach((node) => {
    node.style.background = slipColor;
    node.style.backgroundColor = slipColor;
  });

  // Convert inline SVG vote button to PNG so html2canvas renders it reliably
  const voteImg = clone.querySelector('.vslip-vote-custom-img');
  if (voteImg && voteImg.src.startsWith('data:image/svg+xml')) {
    const svgImg = new Image();
    svgImg.src = voteImg.src;
    await new Promise((r) => { svgImg.onload = r; svgImg.onerror = r; });
    const c = document.createElement('canvas');
    c.width = 195;
    c.height = 123;
    c.getContext('2d').drawImage(svgImg, 0, 0, 195, 123);
    voteImg.src = c.toDataURL('image/png');
  }

  // 0x0 clip wrapper at (0,0): invisible on screen AND 0px left-shift for html2pdf
  const clipBox = document.createElement('div');
  clipBox.style.cssText = 'position:fixed; left:0; top:0; width:0; height:0; overflow:hidden; pointer-events:none;';

  const host = document.createElement('div');
  host.style.cssText = 'position:relative; left:0; top:0; width:700px; background:#ffffff; margin:0; padding:0; box-sizing:border-box;';
  host.appendChild(clone);
  clipBox.appendChild(host);
  document.body.appendChild(clipBox);

  fitSlipCandidateNames(host);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  try {
    const worker = window.html2pdf().set({
      margin: 0,
      html2canvas: {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
        width: 700,
        height: clone.offsetHeight,
        windowWidth: 700
      },
      jsPDF: { unit: 'mm', format: 'a5', orientation: 'landscape' }
    });

    const canvas = await worker.from(clone).toCanvas().get('canvas');
    const pdf = await worker.toPdf().get('pdf');

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 6;
    const ratio = Math.min((pageW - margin * 2) / canvas.width, (pageH - margin * 2) / canvas.height);
    const drawW = canvas.width * ratio;
    const drawH = canvas.height * ratio;
    const offsetX = (pageW - drawW) / 2;
    const offsetY = (pageH - drawH) / 2;

    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, pageW, pageH, 'F');
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.98), 'JPEG', offsetX, offsetY, drawW, drawH);
    pdf.save(`Voter_Slip_${voter.slNo}.pdf`);
  } finally {
    clipBox.remove();
  }
};

window.toggleOneSlipShare = function (ev, idx) {
  ev.stopPropagation();
  const target = document.getElementById('vslip-share-' + idx);
  const card = document.getElementById('vslip-' + idx);
  const wasHidden = target ? target.hidden : true;

  document.querySelectorAll('.vslip-share-menu').forEach((m) => { m.hidden = true; });
  document.querySelectorAll('.vslip.share-open').forEach((c) => { c.classList.remove('share-open'); });

  if (target && wasHidden) {
    target.hidden = false;
    if (card) card.classList.add('share-open');
  }
};

window.shareOneSlip = async function (idx, channel) {
  const voter = currentRenderedVoters[idx];
  if (!voter) return;
  const text = formatSlipShareText(voter);
  if (channel === 'whatsapp') return window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  if (channel === 'email') {
    const subject = `Voter Slip - ${voter.name || voter.epicNo} (Sr: ${voter.slNo})`;
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
    window.open(gmailUrl, '_blank');
    return;
  }
  if (navigator.share) {
    await navigator.share({ title: 'Voter Slip', text });
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
};

// Global Live English -> Gujarati Dropdown Suggestions + Virtual Gujarati Keyboard
(function initLiveGujaratiAutoTyping() {
  const cache = new Map();
  let debounceTimer = null;
  let activeInput = null;
  let currentWordMeta = null; // { start, end, rawEng }
  let suggestions = [];
  let selectedIndex = 0;

  const GUJARATI_FIELD_IDS = new Set([
    'sarpanchName',
    'memberName',
    'boothName',
    'slipGamName',
    'slipTitle',
    'slipPanelName',
    'slipSlogan',
    'slipAppeal',
    'slipPublisher',
    'printSlipSearch',
    'globalSearchInput'
  ]);

  function isGujaratiInput(el) {
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return false;
    if (el.type && !['text', 'search'].includes(el.type)) return false;
    return GUJARATI_FIELD_IDS.has(el.id) || el.getAttribute('lang') === 'gu';
  }

  function triggerFieldUpdate(target) {
    if (!target) return;
    if (target.id === 'printSlipSearch') {
      slipBatchOffset = 0;
      renderPrintSlips();
    } else if (target.id === 'globalSearchInput') {
      scheduleGlobalSearch();
    } else if (target.id === 'slipGamName') {
      renderCustomSlipPreview();
      if (loadedVoters.length) renderPrintSlips();
    } else if (target.id && target.id.startsWith('slip')) {
      renderCustomSlipPreview();
    } else {
      updateContext();
    }
  }

  // ---------------------------------------------------------------------------
  // 1. SUGGESTION DROPDOWN UI & TRANSLITERATION FETCH (Top 5 Choices)
  // ---------------------------------------------------------------------------
  const menu = document.createElement('div');
  menu.className = 'guj-suggest-menu';
  menu.hidden = true;
  document.body.appendChild(menu);

  function hideMenu() {
    menu.hidden = true;
    suggestions = [];
    selectedIndex = 0;
    currentWordMeta = null;
  }

  function positionMenu(input) {
    const rect = input.getBoundingClientRect();
    menu.style.left = Math.min(rect.left, window.innerWidth - 240) + 'px';
    menu.style.top = rect.bottom + 4 + 'px';
    menu.style.minWidth = Math.max(170, Math.min(rect.width, 280)) + 'px';
  }

  function renderMenu() {
    if (!activeInput || !suggestions.length) {
      hideMenu();
      return;
    }
    menu.innerHTML = '';
    suggestions.forEach((word, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'guj-suggest-item' + (idx === selectedIndex ? ' active' : '');

      const label = document.createElement('span');
      label.textContent = word;

      const numHint = document.createElement('span');
      numHint.className = 'guj-suggest-num';
      numHint.textContent = idx + 1;

      btn.append(label, numHint);
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        applySuggestion(word, true);
      });
      menu.appendChild(btn);
    });
    positionMenu(activeInput);
    menu.hidden = false;
  }

  function applySuggestion(chosenWord, addTrailingSpace = true) {
    if (!activeInput || !currentWordMeta) return;
    const val = activeInput.value;
    const before = val.slice(0, currentWordMeta.start);
    const after = val.slice(currentWordMeta.end);
    const spacer = addTrailingSpace && !after.startsWith(' ') ? ' ' : '';

    activeInput.value = before + chosenWord + spacer + after;
    const newPos = (before + chosenWord + spacer).length;
    activeInput.setSelectionRange(newPos, newPos);

    const target = activeInput;
    hideMenu();
    triggerFieldUpdate(target);
  }

  async function fetchGujaratiSuggestions(engWord) {
    const key = engWord.toLowerCase();
    if (cache.has(key)) return cache.get(key);

    try {
      const url = `https://inputtools.google.com/request?text=${encodeURIComponent(key)}&itc=gu-t-i0-und&num=5&cp=0&cs=1&ie=utf-8&oe=utf-8`;
      const res = await fetch(url);
      const data = await res.json();
      if (data && data[0] === 'SUCCESS' && Array.isArray(data[1]?.[0]?.[1])) {
        const list = [...new Set([...data[1][0][1], engWord])];
        cache.set(key, list);
        return list;
      }
    } catch (_) {}
    return [engWord];
  }

  function getAsciiWordAtCursor(input) {
    const pos = input.selectionStart ?? input.value.length;
    const textBefore = input.value.slice(0, pos);
    const match = textBefore.match(/([a-zA-Z]+)$/);
    if (!match) return null;
    return {
      rawEng: match[1],
      start: pos - match[1].length,
      end: pos
    };
  }

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (!isGujaratiInput(target)) return;
    activeInput = target;

    const wordInfo = getAsciiWordAtCursor(target);
    if (!wordInfo) {
      hideMenu();
      return;
    }

    currentWordMeta = wordInfo;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      const snap = wordInfo.rawEng;
      const list = await fetchGujaratiSuggestions(snap);
      if (!activeInput || !currentWordMeta || currentWordMeta.rawEng !== snap) return;
      suggestions = list;
      selectedIndex = 0;
      renderMenu();
    }, 130);
  });

  document.addEventListener('keydown', (e) => {
    if (menu.hidden || !suggestions.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIndex = (selectedIndex + 1) % suggestions.length;
      renderMenu();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIndex = (selectedIndex - 1 + suggestions.length) % suggestions.length;
      renderMenu();
    } else if (e.key === 'Enter' || e.key === 'Tab' || e.key === ' ') {
      e.preventDefault();
      applySuggestion(suggestions[selectedIndex], true);
    } else if (e.key >= '1' && e.key <= String(suggestions.length)) {
      e.preventDefault();
      applySuggestion(suggestions[Number(e.key) - 1], true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      hideMenu();
    }
  });

  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target) && e.target !== activeInput) {
      hideMenu();
    }
  });

  window.addEventListener('scroll', () => {
    if (!menu.hidden && activeInput) positionMenu(activeInput);
  }, true);

  // ---------------------------------------------------------------------------
  // 2. DOCKED VIRTUAL GUJARATI KEYBOARD + INLINE INPUT ICONS
  // ---------------------------------------------------------------------------
  const MATRA_KEYS = ['ા', 'િ', 'ી', 'ુ', 'ૂ', 'ૃ', 'ે', 'ૈ', 'ો', 'ૌ', 'ં', 'ઃ', '્'];

  const KEY_TABS = {
    consonants: [
      'ક', 'ખ', 'ગ', 'ઘ', 'ઙ', 'ચ', 'છ', 'જ', 'ઝ', 'ઞ', 'ટ',
      'ઠ', 'ડ', 'ઢ', 'ણ', 'ત', 'થ', 'દ', 'ધ', 'ન', 'પ', 'ફ',
      'બ', 'ભ', 'મ', 'ય', 'ર', 'લ', 'વ', 'શ', 'ષ', 'સ', 'હ',
      'ળ', 'ક્ષ', 'જ્ઞ', 'ત્ર', 'શ્ર', 'અ', 'આ', 'ઇ', 'ઈ', 'ઉ', 'એ'
    ],
    vowels: [
      'અ', 'આ', 'ઇ', 'ઈ', 'ઉ', 'ઊ', 'ઋ', 'એ', 'ઐ', 'ઓ', 'ઔ',
      'અં', 'અઃ', '૦', '૧', '૨', '૩', '૪', '૫', '૬', '૭', '૮',
      '૯', '.', ',', '-', '/', '(', ')', '।', '₹', 'ૐ', 'ઁ'
    ]
  };

  let activeTab = 'consonants';

  const kbPanel = document.createElement('div');
  kbPanel.className = 'guj-kb-panel';
  kbPanel.hidden = true;
  
  kbPanel.innerHTML = `
    <div class="guj-kb-head">
      <div class="guj-kb-title-wrap">
        <div class="guj-kb-title">⌨️ ગુજરાતી કીબોર્ડ</div>
        <div class="guj-kb-target-badge" id="gujKbTargetLabel">લખવા માટે કોઈપણ નામનું ખાનું પસંદ કરો</div>
      </div>
      <button type="button" class="guj-kb-close" id="gujKbCloseBtn" title="બંધ કરો" aria-label="બંધ કરો">✕</button>
    </div>
    <div class="guj-kb-body">
      <div class="guj-kb-toolbar">
        <div class="guj-kb-tabs">
          <button type="button" class="guj-kb-tab active" data-kbtab="consonants">કક્કો (વ્યંજન)</button>
          <button type="button" class="guj-kb-tab" data-kbtab="vowels">સ્વર + અંક (૦-૯)</button>
        </div>
        <span style="font-size:11.5px; font-weight:700; color:#475569;">માત્રાઓ (પીળા બટન)</span>
      </div>
      <div class="guj-kb-matra-strip" id="gujKbMatraStrip"></div>
      <div class="guj-kb-grid" id="gujKbGrid"></div>
      <div class="guj-kb-footer">
        <button type="button" class="guj-key space" id="gujKbSpaceBtn">Space (જગ્યા)</button>
        <button type="button" class="guj-key ctrl danger" id="gujKbBackBtn">⌫ Backspace</button>
      </div>
    </div>
  `;

  document.body.appendChild(kbPanel);
  const kbGrid = kbPanel.querySelector('#gujKbGrid');
  const matraStrip = kbPanel.querySelector('#gujKbMatraStrip');
  const targetLabel = kbPanel.querySelector('#gujKbTargetLabel');

  const kbHead = kbPanel.querySelector('.guj-kb-head');
  let isDragging = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  kbHead?.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    isDragging = true;
    const rect = kbPanel.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    kbPanel.style.right = 'auto';
    kbPanel.style.bottom = 'auto';
    kbPanel.style.left = rect.left + 'px';
    kbPanel.style.top = rect.top + 'px';
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const maxLeft = window.innerWidth - kbPanel.offsetWidth - 8;
    const maxTop = window.innerHeight - kbPanel.offsetHeight - 8;
    kbPanel.style.left = Math.max(8, Math.min(e.clientX - dragOffsetX, maxLeft)) + 'px';
    kbPanel.style.top = Math.max(8, Math.min(e.clientY - dragOffsetY, maxTop)) + 'px';
  });

  document.addEventListener('mouseup', () => {
    isDragging = false;
  });

  function updateTargetBadge(field) {
    if (!targetLabel || !field) return;
    const labelText =
      field.closest('label')?.textContent?.trim().split('\n')[0] ||
      field.placeholder ||
      field.id;
    targetLabel.textContent = 'સક્રિય ખાનું: ' + labelText;
  }

  document.addEventListener('focusin', (e) => {
    if (isGujaratiInput(e.target)) {
      activeInput = e.target;
      updateTargetBadge(e.target);
    }
  });

  function getTargetField() {
    if (activeInput && document.body.contains(activeInput)) return activeInput;
    const fallback = document.getElementById('sarpanchName') || document.getElementById('memberName');
    if (fallback) {
      activeInput = fallback;
      updateTargetBadge(fallback);
    }
    return activeInput;
  }

  function insertTextAtCursor(text) {
    const field = getTargetField();
    if (!field) return;
    hideMenu();
    field.focus();
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? field.value.length;
    field.value = field.value.slice(0, start) + text + field.value.slice(end);
    const nextPos = start + text.length;
    field.setSelectionRange(nextPos, nextPos);
    triggerFieldUpdate(field);
  }

  function backspaceAtCursor() {
    const field = getTargetField();
    if (!field) return;
    hideMenu();
    field.focus();
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? field.value.length;
    if (start !== end) {
      field.value = field.value.slice(0, start) + field.value.slice(end);
      field.setSelectionRange(start, start);
    } else if (start > 0) {
      field.value = field.value.slice(0, start - 1) + field.value.slice(end);
      field.setSelectionRange(start - 1, start - 1);
    }
    triggerFieldUpdate(field);
  }

  function renderMatraStrip() {
    matraStrip.innerHTML = '';
    MATRA_KEYS.forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'guj-key matra';
      btn.textContent = m;
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        insertTextAtCursor(m);
      });
      matraStrip.appendChild(btn);
    });
  }

  function renderKeyboardKeys() {
    kbGrid.innerHTML = '';
    KEY_TABS[activeTab].forEach((ch) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = 'guj-key';
      key.textContent = ch;
      key.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        insertTextAtCursor(ch);
      });
      kbGrid.appendChild(key);
    });
  }

  function setKeyboardOpen(open) {
    kbPanel.hidden = !open;
    document.body.classList.toggle('guj-kb-open', open);
    if (open) {
      renderMatraStrip();
      renderKeyboardKeys();
      const field = getTargetField();
      if (field) {
        field.focus();
        field.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  function attachInlineKeyboardButtons() {
    document.querySelectorAll('input').forEach((input) => {
      if (!isGujaratiInput(input)) return;
      if (input.dataset.gujInlineWired) return;
      if (input.classList.contains('combo-input')) return;

      input.dataset.gujInlineWired = '1';

      const wrap = document.createElement('div');
      wrap.className = 'guj-input-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);

      const iconBtn = document.createElement('button');
      iconBtn.type = 'button';
      iconBtn.className = 'guj-inline-kb-btn';
      iconBtn.title = 'ગુજરાતી કીબોર્ડ ખોલો / બંધ કરો';
      iconBtn.setAttribute('aria-label', 'ગુજરાતી કીબોર્ડ');
      iconBtn.textContent = '⌨️';

      iconBtn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        const isSameFieldOpen = !kbPanel.hidden && activeInput === input;
        activeInput = input;
        updateTargetBadge(input);
        setKeyboardOpen(!isSameFieldOpen);

        document
          .querySelectorAll('.guj-inline-kb-btn')
          .forEach((b) => b.classList.remove('active'));
        if (!kbPanel.hidden) iconBtn.classList.add('active');
      });

      wrap.appendChild(iconBtn);
    });
  }

  kbPanel.querySelector('#gujKbHalantBtn')?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    insertTextAtCursor('્');
  });

  kbPanel.querySelector('#gujKbSpaceBtn')?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    insertTextAtCursor(' ');
  });

  kbPanel.querySelector('#gujKbBackBtn')?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    backspaceAtCursor();
  });

  kbPanel.querySelectorAll('[data-kbtab]').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      activeTab = tabBtn.dataset.kbtab;
      kbPanel.querySelectorAll('[data-kbtab]').forEach((b) =>
        b.classList.toggle('active', b === tabBtn)
      );
      renderKeyboardKeys();
    });
  });

  kbPanel.querySelector('#gujKbCloseBtn')?.addEventListener('click', () => {
    setKeyboardOpen(false);
    document
      .querySelectorAll('.guj-inline-kb-btn')
      .forEach((b) => b.classList.remove('active'));
  });

  window.toggleGujaratiKeyboard = function () {
    const field = getTargetField();
    const shouldOpen = kbPanel.hidden;
    if (field) updateTargetBadge(field);
    setKeyboardOpen(shouldOpen);

    document.querySelectorAll('.guj-inline-kb-btn').forEach((btn) => {
      const wrap = btn.closest('.guj-input-wrap');
      const isTarget = !kbPanel.hidden && wrap && field && wrap.contains(field);
      btn.classList.toggle('active', Boolean(isTarget));
    });
  };
  
  attachInlineKeyboardButtons();
})();
const VILLAGE_STORAGE_KEY = 'gp2026_selected_village';

function syncSelectedVillage(villageName) {
  const cleanName = (villageName || '').trim();

  if (cleanName) {
    localStorage.setItem(VILLAGE_STORAGE_KEY, cleanName);
  } else {
    localStorage.removeItem(VILLAGE_STORAGE_KEY);
  }

  const banner = document.getElementById('activeVillageBanner');
  const display = document.getElementById('globalVillageDisplay');
  if (display) display.textContent = cleanName || '—';
  if (banner) banner.style.display = cleanName ? 'inline-flex' : 'none';

  document.querySelectorAll('.selected-village-text').forEach((node) => {
    node.textContent = cleanName || 'ગામ પસંદ કરો';
  });
}

const selectedVillage = document.getElementById('villageInput')?.value || '';
syncSelectedVillage(selectedVillage);
// 1. Restore saved village immediately when any page loads
document.addEventListener('DOMContentLoaded', () => {
  const savedVillage = localStorage.getItem(VILLAGE_STORAGE_KEY) || '';
  syncSelectedVillage(savedVillage);
});

function wireEvents() {
  el.dist.addEventListener('change', () => onDistrict().catch((e) => toast(e.message, 'bad')));
  el.taluka.addEventListener('change', () => onTaluka().catch((e) => toast(e.message, 'bad')));
  el.vill.addEventListener('change', () => onVillage().catch((e) => toast(e.message, 'bad')));
  el.ward.addEventListener('change', onWard);

  el.sarpanchSl.addEventListener('change', () => loadSarpanch()); 
  el.sarpanchSl.addEventListener('blur', () => loadSarpanch());
  el.sarpanchName.addEventListener('input', updateContext);
  el.memberNo.addEventListener('input', updateContext);

  /* a hand typed / pasted path previews straight from the server's disk */
  [[el.spSymbolPath, el.spSymbolPreview], [el.memberSymbolPath, el.memberSymbolPreview],
   [el.spPhotoPath, el.spPhotoPreview], [el.memberPhotoPath, el.memberPhotoPreview],
   [el.designPath, el.designPreview]].forEach(([input, preview]) => {
    input.addEventListener('change', () => {
      setPreview(preview, input.value.trim() ? localImage(input.value.trim()) : '');
    });
  });

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.nav));
  });

  document.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => openSheet(btn.dataset.pick));
  });
  document.querySelectorAll('.uploader').forEach(wireUploader);

  el.symbolSearch.addEventListener('input', renderSymbolGrid);
  el.symbolGrid.addEventListener('click', (ev) => {
    const card = ev.target.closest('.symbol-card');
    if (!card || !state.pick) return;
    const symbol = state.byId.get(parseInt(card.dataset.id, 10));
    applySymbol(state.pick, symbol || null);
    closeSheet();
  });
  el.sheet.querySelectorAll('[data-close]').forEach((n) => n.addEventListener('click', closeSheet));
  el.sheet.querySelector('[data-clear-symbol]').addEventListener('click', () => {
    if (state.pick) applySymbol(state.pick, null);
    closeSheet();
  });

  el.memberList.addEventListener('click', (ev) => {
    const row = ev.target.closest('.row');
    if (!row) return;
    loadMember(parseInt(row.dataset.ward, 10), parseInt(row.dataset.member, 10)).catch((e) =>
      toast(e.message, 'bad')
    );
  });
  el.reloadList.addEventListener('click', () => {
    loadMemberList();
    loadSarpanch(true);
  });

  el.logoutBtn.addEventListener('click', logout);
  el.saveBtn.addEventListener('click', save);
  el.clearBtn.addEventListener('click', () => { clearMember(); updateContext(); });
  el.applyAllBtn.addEventListener('click', applyToAll);
  el.globalSearchInput.addEventListener('input', scheduleGlobalSearch);

  document.querySelectorAll('input[name=designMode]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (isNormalDesign() && state.meta && state.meta.slipImagePath) {
        el.designPath.value = state.meta.slipImagePath;
        setPreview(el.designPreview, localImage(state.meta.slipImagePath));
      }
    });
  });

  document.addEventListener('keydown', (ev) => {
    const key = ev.key.toLowerCase();

    // Keep existing Ctrl + S save shortcut as-is
    if ((ev.ctrlKey || ev.metaKey) && key === 's') {
      ev.preventDefault();
      save();
      return;
    }

    // Close symbol sheet, share menus, or Gujarati keyboard on Escape
    if (ev.key === 'Escape') {
      if (el.sheet && !el.sheet.hidden) {
        closeSheet();
        return;
      }
      if (el.shareMenu && !el.shareMenu.hidden) {
        el.shareMenu.hidden = true;
        return;
      }
      const kbPanel = document.querySelector('.guj-kb-panel');
      if (kbPanel && !kbPanel.hidden && typeof window.toggleGujaratiKeyboard === 'function') {
        window.toggleGujaratiKeyboard();
        return;
      }
    }

    // Alt-based speed entry shortcuts (do not interfere with normal typing)
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      if (key === 'k') {
        ev.preventDefault();
        if (typeof window.toggleGujaratiKeyboard === 'function') {
          window.toggleGujaratiKeyboard();
        }
        return;
      }

      if (key === 'n') {
        ev.preventDefault();
        switchView('member');
        nextMember();
        toast('નવો સભ્ય ક્રમ તૈયાર છે (Alt + N)', '');
        return;
      }

      if (key === 'y') {
        ev.preventDefault();
        const activeView = document.querySelector('[data-view]:not([hidden])')?.dataset.view;
        openSheet(activeView === 'sarpanch' ? 'sp' : 'member');
        return;
      }

      const viewMap = {
        '1': 'village',
        '2': 'sarpanch',
        '3': 'member',
        '4': 'list',
        '5': 'customSlip',
        '6': 'printSlip',
        '7': 'search'
      };
      if (viewMap[key]) {
        ev.preventDefault();
        const navBtn = document.querySelector(`[data-nav="${viewMap[key]}"]`);
        if (navBtn) navBtn.click();
        else switchView(viewMap[key]);
      }
    }
  });

  ['slipTitle', 'slipPanelName', 'slipSlogan', 'slipAppeal', 'slipPollTime', 'slipPublisher', 'slipBgColor']
    .forEach((id) => el[id].addEventListener('input', renderCustomSlipPreview));

  el.saveSlipTplBtn.addEventListener('click', saveSlipTemplate);
  el.goPrintSlipBtn.addEventListener('click', () => {
    saveSlipTemplate();
    document.querySelector('[data-nav="printSlip"]').click();
    loadVotersForSlip();
  });

  document.querySelector('[data-nav="customSlip"]')?.addEventListener('click', async () => {
    const cpid = document.getElementById('cpid')?.value.trim();
    if (cpid && !loadedVoters.length && typeof loadVotersForSlip === 'function') {
      await loadVotersForSlip();
    }
    renderCustomSlipPreview();
  });

  document.querySelector('[data-nav="printSlip"]')?.addEventListener('click', async () => {
    const cpid = document.getElementById('cpid')?.value.trim();
    if (cpid && !loadedVoters.length && typeof loadVotersForSlip === 'function') {
      await loadVotersForSlip();
    }
  });
  
  el.loadSlipVotersBtn.addEventListener('click', loadVotersForSlip);
  el.printSlipWard.addEventListener('change', loadVotersForSlip);
  let slipSearchTimer = null;
  el.printSlipSearch.addEventListener('input', () => {
    clearTimeout(slipSearchTimer);
    slipSearchTimer = setTimeout(() => {
      slipBatchOffset = 0;
      renderPrintSlips();
    }, 120);
  });
  el.printSlipLimit.addEventListener('change', () => {
    slipBatchOffset = 0;
    renderPrintSlips();
  });

  document.getElementById('printSlipFrom')?.addEventListener('input', () => {
    slipBatchOffset = 0;
    renderPrintSlips();
  });
  document.getElementById('printSlipTo')?.addEventListener('input', () => {
    slipBatchOffset = 0;
    renderPrintSlips();
  });
  document.getElementById('prevSlipBatchBtn')?.addEventListener('click', () => {
    const step = parseInt(el.printSlipLimit.value, 10) || 200;
    slipBatchOffset = Math.max(0, slipBatchOffset - step);
    renderPrintSlips();
  });
  document.getElementById('nextSlipBatchBtn')?.addEventListener('click', () => {
    const step = parseInt(el.printSlipLimit.value, 10) || 200;
    if (slipBatchOffset + step < loadedVoters.length) {
      slipBatchOffset += step;
      renderPrintSlips();
    }
  });

  document.getElementById('printSlipBatchSelect')?.addEventListener('change', (e) => {
    slipBatchOffset = parseInt(e.target.value, 10) || 0;
    renderPrintSlips();
  });

  el.printSlipsPerPage?.addEventListener('change', renderPrintSlips);
  el.printPaperSize?.addEventListener('change', renderPrintSlips);
  el.printSlipsNowBtn.addEventListener('click', () => {
  applyPrintPageSize();
  window.print();});

  el.shareMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (el.shareMenu) el.shareMenu.hidden = !el.shareMenu.hidden;
  });
 document.addEventListener('click', () => {
    if (el.shareMenu) el.shareMenu.hidden = true;
    document.querySelectorAll('.vslip-share-menu').forEach((m) => { m.hidden = true; });
  });

  el.downloadSlipsPdfBtn.addEventListener('click', async () => {
  if (!currentRenderedVoters.length) return toast('પહેલા મતદારો લોડ કરો', 'bad');
  const paperSize = (document.getElementById('printPaperSize')?.value || 'a4').toLowerCase();
  const perPage = parseInt(document.getElementById('printSlipsPerPage')?.value || '6', 10);

  const cols = perPage === 2 ? 1 : 2;
  const rows = perPage / cols; // 2->2, 4->2, 6->3, 8->4
  const slipCaptureW = cols === 1 ? 680 : 480;

  const origBtnText = el.downloadSlipsPdfBtn.textContent;
  el.downloadSlipsPdfBtn.disabled = true;
  el.downloadSlipsPdfBtn.textContent = '⏳ તૈયાર થાય છે…';

  let cancelSlipPdf = false;

  const veil = document.createElement('div');
  veil.style.cssText =
    'position:fixed; right:20px; bottom:20px; background:#0f172a; color:#ffffff; padding:10px 14px 10px 18px; border-radius:999px; box-shadow:0 6px 20px rgba(0,0,0,0.28); z-index:99998; font-size:14px; font-weight:700; display:flex; align-items:center; gap:12px;';

  const veilText = document.createElement('span');
  veilText.textContent = '⏳ PDF તૈયાર થઈ રહી છે…';

  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.textContent = '✖ Stop';
  stopBtn.style.cssText =
    'background:#dc2626; color:#ffffff; border:none; border-radius:999px; padding:5px 12px; font-size:13px; font-weight:700; cursor:pointer;';
  stopBtn.addEventListener('click', () => {
    cancelSlipPdf = true;
    stopBtn.disabled = true;
    stopBtn.textContent = 'રોકાય છે…';
  });

  veil.append(veilText, stopBtn);

  // Convert inline SVG vote icon to PNG once
  let votePngData = '';
  const sampleSvg = el.slipPrintSheet.querySelector('.vslip-vote-custom-img[src^="data:image/svg+xml"]');
  if (sampleSvg) {
    const svgImg = new Image();
    svgImg.src = sampleSvg.src;
    await new Promise((r) => { svgImg.onload = r; svgImg.onerror = r; });
    const c = document.createElement('canvas');
    c.width = 195;
    c.height = 123;
    c.getContext('2d').drawImage(svgImg, 0, 0, 195, 123);
    votePngData = c.toDataURL('image/png');
  }

  // Stage at exact (0, 0) behind a veil so html2pdf NEVER shifts x/y
  const prevScrollX = window.scrollX;
  const prevScrollY = window.scrollY;
  window.scrollTo(0, 0);

  const stage = document.createElement('div');
  stage.style.cssText = `position:fixed; left:0; top:0; width:${slipCaptureW}px; background:#ffffff; z-index:99999; opacity:0; pointer-events:none; margin:0; padding:0;`;
  document.body.append(stage, veil);

  try {
    const allSlips = Array.from(el.slipPrintSheet.querySelectorAll('.vslip'));
    if (!allSlips.length) return;

    const totalPages = Math.ceil(allSlips.length / perPage);
    if (
      totalPages > 50 &&
      !confirm(`${totalPages} પેજની PDF બનતા થોડો સમય લાગશે. ચાલુ રાખવું છે? (ઝડપી PDF માટે "Print Slip -> Save as PDF" વાપરો)`)
    ) {
      return;
    }

    const initWorker = window.html2pdf().set({
      margin: 0,
      jsPDF: { unit: 'mm', format: paperSize, orientation: 'portrait' }
    });
    const pdf = await initWorker.from(document.createElement('div')).toPdf().get('pdf');
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    const marginMm = 5;
    const gapMm = 3; // Same 3mm gap horizontally AND vertically
    const slotW = (pageW - marginMm * 2 - gapMm * (cols - 1)) / cols;
    const slotH = (pageH - marginMm * 2 - gapMm * (rows - 1)) / rows;

    for (let i = 0; i < allSlips.length; i++) {
      if (cancelSlipPdf) break;
      if (i > 0 && i % perPage === 0) pdf.addPage();
      if (i % 4 === 0) {
        const msg = `⏳ PDF: ${i + 1} / ${allSlips.length} સ્લિપ…`;
        el.downloadSlipsPdfBtn.textContent = msg;
        veilText.textContent = msg;
      await new Promise((r) => setTimeout(r, 0));
      }

      const slipClone = allSlips[i].cloneNode(true);
      slipClone.querySelectorAll('.vslip-actions').forEach((a) => a.remove());
      if (votePngData) {
        slipClone.querySelectorAll('.vslip-vote-custom-img').forEach((img) => { img.src = votePngData; });
      }
      slipClone.style.cssText = `width:${slipCaptureW}px; max-width:${slipCaptureW}px; margin:0; background:#ffffff; box-sizing:border-box;`;
      const slipColor = getSlipTemplate().bgColor || '#5b1d15';
      slipClone.style.setProperty('border-color', slipColor, 'important');
      slipClone.querySelectorAll('.vslip-top, .vslip-foot, .vslip-navy-head, .vslip-navy-foot').forEach((el) => {
      el.style.setProperty('background', slipColor, 'important');
      });

      // Apply compact 2-col proportions when 4, 6, or 8 slips/page is selected
      if (cols === 2) {
        const hero = slipClone.querySelector('.vslip-hero');
        if (hero) hero.style.gridTemplateColumns = '60px 1fr 66px';
        slipClone.querySelectorAll('.vslip-photo').forEach((p) => { p.style.width = '56px'; p.style.height = '66px'; });
        slipClone.querySelectorAll('.vslip-sym-badge').forEach((b) => { b.style.width = '62px'; b.style.height = '62px'; });
        const ballot = slipClone.querySelector('.vslip-ballot');
        if (ballot) ballot.style.gridTemplateColumns = '15% 1fr 14% 15%';
        slipClone.querySelectorAll('.vslip-mini-sym').forEach((m) => { m.style.width = '38px'; m.style.height = '38px'; });
        slipClone.querySelectorAll('.vslip-vote-custom-img').forEach((v) => { v.style.width = '46px'; v.style.height = '32px'; });
      }

        slipClone.querySelectorAll('.vslip-navy-grid').forEach((g) => { g.style.gridTemplateColumns = '40px 48px 1fr 54px'; });
        slipClone.querySelectorAll('.vslip-navy-photo, .vslip-navy-nophoto').forEach((p) => { p.style.width = '42px'; p.style.height = '48px'; });
        slipClone.querySelectorAll('.vslip-navy-name').forEach((n) => { n.style.fontSize = '16px'; });

      stage.innerHTML = '';
      stage.appendChild(slipClone);
      fitSlipCandidateNames(stage);

      const canvas = await window
        .html2pdf()
        .set({
          margin: 0,
          html2canvas: {
            scale: 1.5,
            useCORS: true,
            backgroundColor: '#ffffff',
            x: 0,
            y: 0,
            scrollX: 0,
            scrollY: 0,
            width: slipCaptureW,
            height: slipClone.offsetHeight,
            windowWidth: slipCaptureW,
            onclone: (doc) => {
              doc.querySelectorAll('div').forEach((d) => {
                if (d.style.opacity === '0') d.style.opacity = '1';
              });
            }
          }
        })
        .from(slipClone)
        .toCanvas()
        .get('canvas');

     const posInPage = i % perPage;
    const colIdx = posInPage % cols;
    const rowIdx = Math.floor(posInPage / cols);

    // Fill full column width so the middle gap is strictly gapMm (3mm)
    const drawW = slotW;
    const drawH = Math.min(slotH, (canvas.height / canvas.width) * drawW);
    const drawX = marginMm + colIdx * (slotW + gapMm);
    const drawY = marginMm + rowIdx * (slotH + gapMm) + (slotH - drawH) / 2;

    pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', drawX, drawY, drawW, drawH);
    }

    if (cancelSlipPdf) {
      toast('PDF ડાઉનલોડ રોકી દેવામાં આવ્યું', 'bad');
      return;
    }

    pdf.save(`Voter_Slips_${paperSize.toUpperCase()}_${perPage}_per_page.pdf`);
    toast('PDF ડાઉનલોડ થઈ ગઈ', 'ok');
  } finally {
    stage.remove();
    veil.remove();
    window.scrollTo(prevScrollX, prevScrollY);
    el.downloadSlipsPdfBtn.disabled = false;
    el.downloadSlipsPdfBtn.textContent = origBtnText;
  }
  });


  el.shareBulkWhatsappBtn.addEventListener('click', () => {
    if (!currentRenderedVoters.length) return toast('પહેલા મતદારો લોડ કરો', 'bad');
    const summary = currentRenderedVoters.slice(0, 10).map(formatSlipShareText).join('\n\n====================\n\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(summary), '_blank');
  });

  el.shareBulkEmailBtn?.addEventListener('click', () => {
    if (!currentRenderedVoters.length) return toast('પહેલા મતદારો લોડ કરો', 'bad');
    const summary = currentRenderedVoters
      .slice(0, 5)
      .map(formatSlipShareText)
      .join('\n\n====================\n\n');
    const subject = `Voter Slips - ${el.cpid.value}`;
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(summary)}`;
    window.open(gmailUrl, '_blank');
  });

  el.shareBulkNativeBtn?.addEventListener('click', async () => {
  if (!currentRenderedVoters.length) return toast('પહેલા મતદારો લોડ કરો', 'bad');
  const summary = currentRenderedVoters
    .slice(0, 5)
    .map(formatSlipShareText)
    .join('\n\n====================\n\n');

  if (navigator.share) {
    try {
      await navigator.share({
        title: `Voter Slips - ${el.cpid.value}`,
        text: summary
      });
    } catch (err) {
      /* User cancelled share sheet */
    }
  } else {
    await navigator.clipboard.writeText(summary);
    toast('સ્લિપ ની વિગત કોપી થઈ ગઈ — ગમે તે એપ માં પેસ્ટ કરો', 'ok');
  }
  });

  el.slipCustomPhotoFile.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      slipOverridePhoto = reader.result;
      renderCustomSlipPreview();
    };
  
    reader.readAsDataURL(f);
  });

  el.slipGamName?.addEventListener('input', () => {
  renderCustomSlipPreview();
  if (loadedVoters.length) renderPrintSlips();
  });

  el.slipGamRightFile?.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      slipGamRightImg = reader.result;
      try { localStorage.setItem('gp_slip_gam_right', slipGamRightImg); } catch (err) {}
      renderCustomSlipPreview();
      if (loadedVoters.length) renderPrintSlips();
    };
    reader.readAsDataURL(f);
  });

  el.slipCustomSymbolFile.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      slipOverrideSymbol = reader.result;
      slipOverrideSymbolName = f.name.replace(/\.[^.]+$/, '');
      renderCustomSlipPreview();
    };
    reader.readAsDataURL(f);
  });

  el.slipPickSymbolBtn.addEventListener('click', () => {
    const mode = state.editing ? 'member' : 'sp';
    const triggerBtn = document.querySelector(`[data-pick="${mode}"]`);
    if (triggerBtn) triggerBtn.click();
    const refreshAfterPick = () => {
      slipOverrideSymbol = '';
      slipOverrideSymbolName = '';
      renderCustomSlipPreview();
      el.symbolGrid.removeEventListener('click', refreshAfterPick);
    };
    el.symbolGrid.addEventListener('click', refreshAfterPick);
  });

 document.querySelectorAll('[data-view="customSlip"] input, [data-view="customSlip"] select').forEach((field) => {
    const syncSlips = () => {
      renderCustomSlipPreview();
      if (loadedVoters.length) renderPrintSlips();
    };
    field.addEventListener('input', syncSlips);
    field.addEventListener('change', syncSlips);
  });

  async function loadDashboardFromSQL() {
  try {
    const cpid = el.villageSelect?.value || '';
    const url = cpid ? `/api/dashboard?cpid=${encodeURIComponent(cpid)}` : '/api/dashboard';
    const res = await fetch(url);
    if (!res.ok) throw new Error('Dashboard fetch failed');
    const data = await res.json();

    // Update dashboard summary cards (replace IDs below with your exact dashboard element IDs in index.html)
    if (document.getElementById('dashTotalEntries')) {
      document.getElementById('dashTotalEntries').textContent = data.totalEntries;
    }
    if (document.getElementById('dashTotalSarpanch')) {
      document.getElementById('dashTotalSarpanch').textContent = data.totalSarpanch;
    }
    if (document.getElementById('dashTotalVoters')) {
      document.getElementById('dashTotalVoters').textContent = data.totalVoters;
    }
    if (document.getElementById('dashTotalVillages')) {
      document.getElementById('dashTotalVillages').textContent = data.totalVillages;
    }

    // Populate recent SQL entries table if present
    const tbody = document.getElementById('dashRecentBody');
    if (tbody) {
      tbody.innerHTML = data.recent.length
        ? data.recent
            .map(
              (r) => `
              <tr>
                <td>${r.villageName || r.cpid}</td>
                <td>${r.sarpanchSl} - ${r.sarpanchName}</td>
                <td>${r.wardNo}</td>
                <td>${r.memberNo} - ${r.memberName}</td>
                <td>${r.memberSymbolName || r.spSymbolName || '-'}</td>
                <td>${r.mobile || '-'}</td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="6" class="empty">કોઈ રેકોર્ડ મળ્યા નથી.</td></tr>';
    }
  } catch (err) {
    console.error('[dashboard]', err);
    }
  }
    document.querySelectorAll('input[name="slipShowGam"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      const show = document.querySelector('input[name="slipShowGam"]:checked')?.value !== 'no';
      if (el.slipGamName) el.slipGamName.disabled = !show;
      renderCustomSlipPreview();
      if (loadedVoters.length) renderPrintSlips();
    });
  });

  document.querySelectorAll('input[name="slipShowLogo"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    const showLogo = document.querySelector('input[name="slipShowLogo"]:checked')?.value !== 'no';
    if (el.slipGamRightFile) el.slipGamRightFile.disabled = !showLogo;
    renderCustomSlipPreview();
    if (loadedVoters.length) renderPrintSlips();
    });
  });


}

boot();