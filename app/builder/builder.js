// Klicks Digital Card Builder — three modes:
//   new   : client designs for free, then pays (default)
//   edit  : ?token=…  client's private edit link (change request)
//   admin : ?admin=<orderId>[&change=<changeId>]  designer edits the stored config
import { renderCard, renderVCard, defaultConfig, maxButtons } from '../shared/card-renderer.js';
import { BUTTON_TYPES, SOCIAL_NETWORKS, iconSVG } from '../shared/icons.js';
import { bestTextOn } from '../shared/colors.js';
import { PUBLIC, hasBackend, restGet, callFn, loadPublicSettings, money, slugify, DEMO_PRODUCTS, DEMO_ZONES, DEMO_SETTINGS } from '../shared/config.js';
import { STR, fmt } from './i18n.js';
import { runChecks, textWidth, countLines, geometry, slotWidth, extractPalette } from './assistant.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const params = new URLSearchParams(location.search);
const MODE = params.get('token') ? 'edit' : params.get('admin') ? 'admin' : 'new';
const DRAFT_KEY = 'klicks-card-draft-v1';

// ---------- state ----------
let T, S, sb = null;               // tokens, settings, supabase client (admin only)
let lang = localStorage.getItem('klicks-lang') || ((navigator.language || 'en').startsWith('es') ? 'es' : 'en');
let cfg = defaultConfig();
let step = 0;
let assistantMode = localStorage.getItem('klicks-assistant') || 'essential';
const imgMeta = {}; let logoPalette = [];
const dismissed = new Set(), skipped = new Set(), applied = new Set();
const undoStack = [];
let imageUrls = {};                // storage:<path> -> signed URL (edit/admin)
let products = [], zones = [];
let editInfo = null;               // edit mode payload
let scaleInfo = null;
const order = { nfcColor: 'white', qty: {}, zoneId: null, sameEmail: true, otherEmail: '', contactName: '', contactPhone: '', domainType: 'klicks', domain: '', address: { line1: '', line2: '', city: '', postcode: '', country: '' }, terms: false, notes: '' };

const t = () => STR[lang];
const stepNames = () => {
  const s = t().steps;
  if (MODE === 'new') return s;
  return [...s.slice(0, 8), MODE === 'edit' ? t().editSteps : t().admin.save];
};

// ---------- path helpers ----------
function getPath(o, p) { return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o, p, v) {
  const ks = p.split('.'); let a = o;
  ks.slice(0, -1).forEach((k) => { if (a[k] == null) a[k] = {}; a = a[k]; });
  a[ks[ks.length - 1]] = v;
}

// ---------- boot ----------
async function boot() {
  T = await fetch(new URL('../shared/design-tokens.json', import.meta.url)).then((r) => r.json());
  try { S = await loadPublicSettings(); } catch (e) { console.warn(e); S = { ...DEMO_SETTINGS }; }
  if (S.design_tokens) T = deepMerge(T, S.design_tokens);
  if (S.min_scale) T.card.minScale = Number(S.min_scale);
  loadFonts();

  if (MODE === 'new') {
    const d = safeJSON(localStorage.getItem(DRAFT_KEY));
    if (d?.cfg?.version) { cfg = deepMerge(defaultConfig(), d.cfg); Object.assign(order, d.order || {}); step = d.step || 0; Object.assign(imgMeta, d.imgMeta || {}); logoPalette = d.logoPalette || []; }
    else cfg.buttons.items.forEach((it) => { it.label = t().btnTypes[it.type]; });
    (d?.dismissed || []).forEach((x) => dismissed.add(x));
    await loadCatalog();
    if (params.get('paid')) { localStorage.removeItem(DRAFT_KEY); return renderThanks(); }
    if (params.get('cancelled')) toast(t().cancelled);
  } else if (MODE === 'edit') {
    try {
      editInfo = await callFn('edit-order', null, 'GET', '?token=' + encodeURIComponent(params.get('token')));
      cfg = deepMerge(defaultConfig(), editInfo.config); imageUrls = editInfo.images || {};
      if (editInfo.lang) lang = editInfo.lang;
    } catch (e) { return renderFatal(t().edit.invalid); }
  } else {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    sb = createClient(PUBLIC.SUPABASE_URL, PUBLIC.SUPABASE_ANON_KEY);
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.href = 'admin/?next=' + encodeURIComponent(location.href); return; }
    const changeId = params.get('change');
    const q = changeId ? sb.from('changes').select('config').eq('id', changeId).single() : sb.from('orders').select('config').eq('id', params.get('admin')).single();
    const { data, error } = await q; if (error) return renderFatal(error.message);
    cfg = deepMerge(defaultConfig(), data.config);
    imageUrls = await signRefs(collectRefs(cfg));
  }
  renderShell(); renderStep(); updatePreview();
}

function deepMerge(base, over) {
  if (Array.isArray(over) || typeof over !== 'object' || over === null) return over === undefined ? base : over;
  const out = Array.isArray(base) ? [] : { ...base };
  for (const k of Object.keys(over)) out[k] = (base && typeof base[k] === 'object' && !Array.isArray(base[k])) ? deepMerge(base[k], over[k]) : over[k];
  return out;
}
function safeJSON(s) { try { return JSON.parse(s); } catch { return null; } }
function loadFonts() {
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?' + T.fonts.allowed.map((f) => 'family=' + f.replace(/ /g, '+') + ':wght@400;500;700;800').join('&') + '&display=swap';
  document.head.appendChild(l);
  l.onload = () => document.fonts?.ready.then(() => { refreshHints(); refreshAssistant(); });
}
async function loadCatalog() {
  if (!hasBackend()) { products = DEMO_PRODUCTS; zones = DEMO_ZONES; }
  else {
    try {
      products = await restGet('products?select=id,name_en,name_es,desc_en,desc_es,price,photo_path,has_nfc,sort_order&active=eq.true&order=sort_order');
      products.forEach((p) => { p.photo_url = p.photo_path ? `${PUBLIC.SUPABASE_URL}/storage/v1/object/public/product-photos/${p.photo_path}` : ''; });
      zones = await restGet('shipping_zones?select=id,country,zone,carrier,rate&active=eq.true&order=sort_order');
      zones.forEach((z) => { z.label = `${z.zone} — ${z.carrier}`; });
    } catch (e) { console.warn(e); products = []; zones = []; }
  }
  if (!order.zoneId && zones[0]) order.zoneId = zones[0].id;
}
function collectRefs(c) {
  const refs = [];
  if (c.banner?.image?.startsWith?.('storage:')) refs.push(c.banner.image);
  if (c.avatar?.image?.startsWith?.('storage:')) refs.push(c.avatar.image);
  return refs;
}
async function signRefs(refs) {
  const out = {};
  for (const r of refs) {
    const { data } = await sb.storage.from('order-assets').createSignedUrl(r.slice(8), 3600);
    if (data) out[r] = data.signedUrl;
  }
  return out;
}

// ---------- persistence ----------
let saveTimer;
function saveDraft() {
  if (MODE !== 'new') return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const d = { cfg, order, step, imgMeta, logoPalette, dismissed: [...dismissed] };
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); }
    catch { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, cfg: { ...cfg, banner: { ...cfg.banner, image: null }, avatar: { ...cfg.avatar, image: null } } })); } catch { /* quota */ } }
  }, 300);
}

// ---------- shell ----------
function renderShell() {
  document.documentElement.lang = lang;
  document.title = 'Klicks — ' + t().appTitle;
  $('#app').innerHTML = `
  <header class="top">
    <a class="brand" href="${PUBLIC.CARDS_BASE_URL}" aria-label="Klicks Creatives"><span class="dot"></span>Klicks <b>${esc(t().appTitle)}</b></a>
    ${MODE === 'admin' ? `<span class="pill">${esc(t().admin.mode)}</span>` : ''}
    <div class="top-r">
      <label class="assist-mode">${esc(t().assistant)}
        <select id="amode">${['off', 'essential', 'creative'].map((m) => `<option value="${m}"${m === assistantMode ? ' selected' : ''}>${esc(t()['mode' + m[0].toUpperCase() + m.slice(1)])}</option>`).join('')}</select>
      </label>
      <div class="lang" role="group" aria-label="Language">${['en', 'es'].map((l) => `<button data-lang="${l}" class="${l === lang ? 'on' : ''}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join('')}</div>
      <a class="wa" href="https://wa.me/${(S.whatsapp || PUBLIC.WHATSAPP).replace(/\D/g, '')}" target="_blank" rel="noopener" aria-label="${esc(t().whatsappHelp)}" title="${esc(t().whatsappHelp)}">${iconSVG('whatsapp', 22)}</a>
    </div>
  </header>
  <nav class="steps" id="steps" aria-label="Steps"></nav>
  <div class="main">
    <section class="panel" id="panel" aria-live="polite"></section>
    <section class="stage">
      <div id="assist" class="assist" role="region" aria-label="${esc(t().suggestions)}"></div>
      <div class="device" role="group">${['desktop', 'mobile'].map((d) => `<button data-device="${d}" class="${d === 'desktop' ? 'on' : ''}">${esc(t()[d])}</button>`).join('')}</div>
      <div class="frame-wrap" id="fw"><iframe id="preview" title="Preview" sandbox="allow-scripts allow-same-origin allow-popups allow-downloads"></iframe></div>
    </section>
  </div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <div id="tip" class="tip" role="tooltip"></div>`;
  $('#amode').onchange = (e) => { assistantMode = e.target.value; localStorage.setItem('klicks-assistant', assistantMode); refreshAssistant(); };
  $$('[data-lang]').forEach((b) => b.onclick = () => { lang = b.dataset.lang; localStorage.setItem('klicks-lang', lang); renderShell(); renderStep(); updatePreview(); });
  $$('[data-device]').forEach((b) => b.onclick = () => { $$('[data-device]').forEach((x) => x.classList.toggle('on', x === b)); $('#fw').classList.toggle('mobile', b.dataset.device === 'mobile'); });
  bindTooltips(document.body);
}

function renderSteps() {
  $('#steps').innerHTML = stepNames().map((n, i) => `<button class="${i === step ? 'on' : ''} ${i < step ? 'done' : ''}" data-go="${i}" aria-current="${i === step ? 'step' : 'false'}"><span>${i + 1}</span>${esc(n)}</button>`).join('');
  $$('[data-go]').forEach((b) => b.onclick = () => go(+b.dataset.go));
}
function go(i) { step = Math.max(0, Math.min(stepNames().length - 1, i)); renderStep(); saveDraft(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

// ---------- form helpers ----------
const lbl = (text, inner, extra = '') => `<label class="f ${extra}"><span>${esc(text)}</span>${inner}</label>`;
function inp(path, label, o = {}) {
  const v = getPath(cfg, path) ?? '';
  const m = o.measure ? ` data-measure='${JSON.stringify(o.measure)}'` : '';
  const el = o.area ? `<textarea data-path="${path}" rows="2" maxlength="${o.max || 500}">${esc(v)}</textarea>`
    : `<input data-path="${path}" type="${o.type || 'text'}" value="${esc(v)}" ${o.max ? `maxlength="${o.max}"` : ''} placeholder="${esc(o.ph || '')}" ${o.auto ? `autocomplete="${o.auto}"` : ''}>`;
  return lbl(label, el + `<small class="hint" data-hint="${path}"${m}>${esc(o.hint || '')}</small>`);
}
function sel(path, label, opts) {
  const v = getPath(cfg, path);
  return lbl(label, `<select data-path="${path}">${opts.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
}
function seg(path, label, opts, rerender = false) {
  const v = getPath(cfg, path);
  return `<fieldset class="f seg"><legend>${esc(label)}</legend><div>${opts.map(([k, l]) => `<button type="button" data-set="${path}" data-val='${JSON.stringify(k)}' ${rerender ? 'data-rr' : ''} class="${JSON.stringify(k) === JSON.stringify(v) ? 'on' : ''}" aria-pressed="${JSON.stringify(k) === JSON.stringify(v)}">${l}</button>`).join('')}</div></fieldset>`;
}
const col = (path, label) => lbl(label, `<span class="color"><input type="color" data-path="${path}" value="${esc(getPath(cfg, path) || '#000000')}"><input data-path="${path}" value="${esc(getPath(cfg, path) || '')}" maxlength="9" class="hex"></span>`);
const chk = (path, label) => `<label class="chk"><input type="checkbox" data-path="${path}" ${getPath(cfg, path) ? 'checked' : ''}> ${esc(label)}</label>`;

// ---------- steps ----------
function renderStep() {
  renderSteps();
  const L = t(), last = stepNames().length - 1;
  let h = `<h2>${step + 1}. ${esc(stepNames()[step])}</h2>`;
  const g = geometry(T);
  switch (step) {
    case 0:
      h += sel('business.sector', L.sector, Object.entries(L.sectors));
      h += inp('business.line1', L.line1, { max: 60, auto: 'name', measure: { size: T.identity.line1Size, weight: T.identity.line1Weight, width: g.content, lines: 1, max: T.identity.maxCharsLine1 } });
      h += inp('business.line2', L.line2, { max: 60, auto: 'organization-title', measure: { size: T.identity.line2Size, weight: T.identity.line2Weight, width: g.content, lines: 1, max: T.identity.maxCharsLine2 } });
      h += inp('business.company', L.company, { max: 80, auto: 'organization' });
      h += inp('business.description', L.description, { area: true, max: 300, measure: { size: T.description.size, weight: 400, width: g.content, lines: T.description.maxLines, max: T.description.maxChars } });
      h += `<div class="row2">${inp('business.phone', L.phone, { type: 'tel', auto: 'tel' })}${inp('business.email', L.email, { type: 'email', auto: 'email' })}</div>`;
      h += inp('business.website', L.website, { type: 'url', ph: 'www.', auto: 'url' });
      h += inp('business.address', L.address, { auto: 'street-address' });
      break;
    case 1:
      h += seg('banner.type', L.bannerType, [['preset', L.preset], ['color', L.solid], ['image', L.image]], true);
      if (cfg.banner.type === 'preset') h += `<div class="swatches">${Object.entries(T.bannerPresets).map(([k, v]) => `<button type="button" data-set="banner.preset" data-val='"${k}"' class="sw ${cfg.banner.preset === k ? 'on' : ''}" style="background:${v}" aria-label="${k}" aria-pressed="${cfg.banner.preset === k}"></button>`).join('')}</div>`;
      if (cfg.banner.type === 'color') h += col('banner.color', L.solid);
      if (cfg.banner.type === 'image') h += upload('banner');
      h += seg('banner.transition', L.transition, T.transitions.map((x) => [x, L.transitions[x]]));
      break;
    case 2:
      h += seg('avatar.mode', L.avatarMode, [['photo', L.withPhoto], ['none', L.noPhoto]], true);
      if (cfg.avatar.mode !== 'none') {
        h += upload('avatar');
        h += seg('avatar.shape', L.shape, [['circle', L.circle], ['square', L.square]]);
        h += seg('avatar.position', L.position, [['left', L.left], ['center', L.center], ['right', L.right]]);
        h += chk('avatar.border', L.border) + chk('avatar.shadow', L.shadow);
      }
      h += seg('identity.align', L.align, [['left', L.left], ['center', L.center], ['right', L.right]]);
      break;
    case 3: {
      const max = maxButtons(T, cfg.buttons.layout);
      h += `<fieldset class="f"><legend>${esc(L.layout)}</legend><div class="layouts">${Object.entries(T.buttonLayouts).filter(([k]) => !k.startsWith('_')).map(([k, v]) =>
        `<button type="button" data-set="buttons.layout" data-val='"${k}"' data-rr class="lay ${cfg.buttons.layout === k ? 'on' : ''}" aria-pressed="${cfg.buttons.layout === k}" title="${esc(v[lang])}" aria-label="${esc(k + ' ' + v[lang])}"><span class="mini">${v.slots.split(' ').map((s) => `<i class="m-${s}"></i>`).join('')}</span><b>${k}</b></button>`).join('')}</div></fieldset>`;
      h += seg('buttons.style', L.style, Object.entries(T.buttonStyles).map(([k, v]) => [k, v[lang]]));
      h += `<div class="items">${cfg.buttons.items.map((it, i) => {
        const sw = i < max ? slotWidth(T, cfg, i) : null;
        return `<div class="item ${i >= max ? 'over' : ''}">
          <div class="item-h"><span class="ic">${iconSVG(it.type, 18)}</span>
            <select data-path="buttons.items.${i}.type" data-rr aria-label="${esc(L.type)}">${BUTTON_TYPES.map((x) => `<option value="${x}"${x === it.type ? ' selected' : ''}>${esc(L.btnTypes[x])}</option>`).join('')}</select>
            <button type="button" class="ib" data-move="${i}" data-dir="-1" aria-label="${esc(L.up)}" title="${esc(L.up)}">↑</button>
            <button type="button" class="ib" data-move="${i}" data-dir="1" aria-label="${esc(L.down)}" title="${esc(L.down)}">↓</button>
            <button type="button" class="ib" data-del="${i}" aria-label="${esc(L.remove)}" title="${esc(L.remove)}">✕</button></div>
          ${inp(`buttons.items.${i}.label`, L.label, { max: 40, measure: sw ? { size: T.buttons.fontSize, weight: it.highlight ? T.buttons.highlightWeight : T.buttons.fontWeight, width: sw.width, lines: sw.lines, max: sw.slot === 's' || sw.slot === 'b' ? T.buttons.maxCharsSquare : sw.slot === 'h' ? T.buttons.maxCharsHalf : T.buttons.maxCharsWide } : null })}
          ${it.type === 'vcard' ? `<small class="hint">${esc(L.valueHint.vcard)}</small>` : inp(`buttons.items.${i}.value`, L.value, { hint: L.valueHint[it.type] || '', type: it.type === 'email' ? 'email' : it.type === 'phone' || it.type === 'whatsapp' ? 'tel' : 'text' })}
          ${chk(`buttons.items.${i}.highlight`, L.highlight)}
        </div>`;
      }).join('')}</div>`;
      h += cfg.buttons.items.length < max ? `<button type="button" class="add" id="addBtn">+ ${esc(L.addButton)}</button>` : `<p class="note">${esc(fmt(L.maxButtons, { n: max }))}</p>`;
      break;
    }
    case 4:
      h += inp('social.header', L.socialHeader, { max: T.social.headerMaxChars, ph: 'Follow Us' });
      h += `<div class="chips">${['Follow Us', 'Stay Connected', 'Connect With Us', 'Contact Us'].map((x) => `<button type="button" data-set="social.header" data-val='${JSON.stringify(x)}' data-rr>${x}</button>`).join('')}</div>`;
      h += seg('social.shape', L.shape, [['circle', L.circle], ['square', L.square], ['none', L.none]]);
      h += `<div class="items">${cfg.social.items.map((s, i) => `<div class="item row">
        <span class="ic">${iconSVG(s.network, 18)}</span>
        <select data-path="social.items.${i}.network" data-rr aria-label="${esc(L.network)}">${SOCIAL_NETWORKS.map((n) => `<option${n === s.network ? ' selected' : ''}>${n}</option>`).join('')}</select>
        <input data-path="social.items.${i}.url" value="${esc(s.url)}" placeholder="${esc(L.url)}" aria-label="${esc(L.url)}">
        <button type="button" class="ib" data-sdel="${i}" aria-label="${esc(L.remove)}" title="${esc(L.remove)}">✕</button></div>`).join('')}</div>`;
      h += cfg.social.items.length < T.social.max ? `<button type="button" class="add" id="addSoc">+ ${esc(L.addSocial)}</button>` : `<p class="note">${esc(L.maxSocial)}</p>`;
      break;
    case 5:
      h += `<div class="row2">${sel('theme.font', L.font, T.fonts.allowed.map((f) => [f, f]))}${sel('theme.bannerFont', L.bannerFont, T.fonts.allowed.map((f) => [f, f]))}</div>`;
      h += `<fieldset class="f"><legend>${esc(L.klicksPalette)}</legend><div class="chips">${[
        ['#ff4000', '#000000'], ['#000000', '#ffffff'], ['#252525', '#ffffff'], ['#b4b3b3', '#000000']
      ].map(([bg, fg]) => `<button type="button" data-palette='${JSON.stringify({ brand: bg, buttonText: fg })}' style="background:${bg};color:${fg}">${bg}</button>`).join('')}</div></fieldset>`;
      h += `<div class="row2">${col('theme.brand', L.brand)}${col('theme.buttonText', L.buttonText)}</div>`;
      h += `<div class="row2">${col('theme.text', L.text)}${col('theme.line2', L.line2c)}</div>`;
      break;
    case 6:
      h += `<div class="row2">${col('theme.cardBg', L.cardBg)}${col('theme.pageBg', L.pageBg)}</div>`;
      h += chk('layout.socialFirst', L.socialFirst);
      break;
    case 7:
      h += `<p>${esc(L.reviewIntro)}</p><div id="review"></div><h3>${esc(L.screens)}</h3><ul id="screens" class="screens"><li>…</li></ul>`;
      runScaleCheck();
      break;
    default:
      if (MODE === 'new' && step === 8) h += productsStep();
      else if (MODE === 'new') h += checkoutStep();
      else if (MODE === 'edit') h += editStep();
      else h += `<button class="primary" id="adminSave">${esc(L.admin.save)}</button><p id="saveMsg" class="note"></p>`;
  }
  h += `<div class="nav">${step > 0 ? `<button type="button" id="prev">← ${esc(L.back)}</button>` : '<span></span>'}${step < last ? `<button type="button" class="primary" id="nextS">${esc(L.next)} →</button>` : ''}</div>`;
  $('#panel').innerHTML = h;
  bindPanel();
  refreshHints();
  refreshAssistant();
}

function upload(kind) {
  const img = cfg[kind].image, L = t();
  const src = img ? (img.startsWith('storage:') ? imageUrls[img] || '' : img) : '';
  return `<div class="up">${src ? `<img src="${esc(src)}" alt="">` : ''}<label class="add">${esc(L.upload)}<input type="file" accept="image/jpeg,image/png,image/webp" data-upload="${kind}" hidden></label>${img ? `<button type="button" class="ib" data-unimg="${kind}" aria-label="${esc(L.removeImage)}" title="${esc(L.removeImage)}">✕</button>` : ''}</div>`;
}

function bindPanel() {
  const P = $('#panel');
  P.oninput = (e) => {
    const el = e.target, p = el.dataset.path; if (!p) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.classList.contains('hex') && !/^#[0-9a-f]{6}$/i.test(v)) { if (v === '' && p === 'theme.line2') setPath(cfg, p, ''); else return; }
    else setPath(cfg, p, v);
    if (el.type === 'color') { const hx = el.parentElement.querySelector('.hex'); if (hx) hx.value = v; }
    if (el.classList.contains('hex')) { const c = el.parentElement.querySelector('[type=color]'); if (c && v) c.value = v; }
    changed(el.hasAttribute('data-rr'));
  };
  P.onclick = async (e) => {
    const b = e.target.closest('button,[data-upload]'); if (!b) return;
    if (b.dataset.set) { setPath(cfg, b.dataset.set, JSON.parse(b.dataset.val)); return changed(true); }
    if (b.dataset.palette) { const p = JSON.parse(b.dataset.palette); cfg.theme.brand = p.brand; cfg.theme.buttonText = p.buttonText; return changed(true); }
    if (b.id === 'addBtn') { cfg.buttons.items.push({ type: 'link', label: t().btnTypes.link, value: '', highlight: false }); return changed(true); }
    if (b.dataset.del != null) { cfg.buttons.items.splice(+b.dataset.del, 1); return changed(true); }
    if (b.dataset.move != null) { const i = +b.dataset.move, j = i + +b.dataset.dir, a = cfg.buttons.items; if (j >= 0 && j < a.length) { [a[i], a[j]] = [a[j], a[i]]; } return changed(true); }
    if (b.id === 'addSoc') { cfg.social.items.push({ network: 'instagram', url: '' }); return changed(true); }
    if (b.dataset.sdel != null) { cfg.social.items.splice(+b.dataset.sdel, 1); return changed(true); }
    if (b.dataset.unimg) { cfg[b.dataset.unimg].image = null; delete imgMeta[b.dataset.unimg]; if (b.dataset.unimg === 'avatar') logoPalette = []; return changed(true); }
    if (b.id === 'prev') return go(step - 1);
    if (b.id === 'nextS') return go(step + 1);
    if (b.id === 'pay') return pay();
    if (b.id === 'submitChange') return submitChange();
    if (b.id === 'dataReq') return dataRequest();
    if (b.id === 'adminSave') return adminSave();
    if (b.dataset.qty) { const id = b.dataset.qty; order.qty[id] = Math.max(0, Math.min(99, (order.qty[id] || 0) + +b.dataset.d)); renderStep(); saveDraft(); }
    if (b.dataset.rv) reviewAction(b);
  };
  $$('[data-upload]', P).forEach((i) => i.onchange = (e) => onUpload(i.dataset.upload, e.target.files[0]));
  $$('[data-o]', P).forEach((el) => {
    const ev = el.type === 'checkbox' || el.type === 'radio' || el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const k = el.dataset.o, v = el.type === 'checkbox' ? el.checked : el.value;
      setPath(order, k, el.type === 'radio' && el.value === 'none' ? null : (v === 'true' ? true : v === 'false' ? false : v));
      saveDraft();
      if (el.hasAttribute('data-rr')) renderStep(); else refreshCheckout();
    });
  });
  bindTooltips(P);
}

let pvTimer;
function changed(rerender) {
  if (rerender) renderStep(); else { refreshHints(); refreshAssistant(); }
  clearTimeout(pvTimer); pvTimer = setTimeout(updatePreview, 120);
  saveDraft();
}

// ---------- live text measurement ----------
function refreshHints() {
  $$('[data-measure]').forEach((h) => {
    const m = JSON.parse(h.dataset.measure), v = getPath(cfg, h.dataset.hint) || '';
    const font = cfg.theme.font, L = t();
    const lines = countLines(v, font, m.size, m.weight, m.width);
    const tooWide = m.lines === 1 ? textWidth(v, font, m.size, m.weight) > m.width : lines > m.lines;
    const over = v.length > m.max;
    h.textContent = fmt(L.chars, { n: v.length, max: m.max }) + (tooWide ? ' · ' + (m.lines > 1 ? fmt(L.lines, { n: lines, max: m.lines }) : L.tooWide) : '');
    h.classList.toggle('warn', tooWide || over);
  });
}

// ---------- preview ----------
function resolveImage(ref) { return ref?.startsWith?.('storage:') ? imageUrls[ref] || '' : ref; }
function cardHTML(c = cfg) {
  const vcf = 'data:text/vcard;charset=utf-8,' + encodeURIComponent(renderVCard(c));
  return renderCard(c, T, { resolveImage, vcardHref: vcf, lang });
}
function updatePreview() { $('#preview').srcdoc = cardHTML(); }

// ---------- uploads ----------
async function onUpload(kind, file) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('JPG, PNG, WebP');
  if (file.size > T.limits.maxImageMB * 1024 * 1024) return toast(`Max ${T.limits.maxImageMB} MB`);
  const bmp = await createImageBitmap(file);
  imgMeta[kind] = { w: bmp.width, h: bmp.height };
  const max = T.limits.imageMaxEdgePx, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let url = file.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/webp', 0.86);
  if (!url.startsWith('data:image/webp') && !url.startsWith('data:image/png')) url = c.toDataURL('image/jpeg', 0.86);
  cfg[kind].image = url;
  if (kind === 'banner') cfg.banner.type = 'image';
  if (kind === 'avatar') { const im = new Image(); im.onload = () => { logoPalette = extractPalette(im); refreshAssistant(); saveDraft(); }; im.src = url; }
  changed(true);
}

// ---------- assistant UI ----------
let current = null;
function allSuggestions() {
  return runChecks(cfg, { T, mode: assistantMode === 'off' ? 'essential' : assistantMode, imgMeta, logoPalette, lang, strings: STR, scale: scaleInfo, step })
    .filter((s) => !dismissed.has(s.id) && !applied.has(s.id));
}
function refreshAssistant() {
  const box = $('#assist'); if (!box) return;
  if (step === 7) renderReview();
  if (assistantMode === 'off') { box.innerHTML = undoBar(); box.hidden = !undoStack.length; return; }
  const list = allSuggestions().filter((s) => assistantMode === 'creative' || s.level === 'essential');
  const fresh = list.filter((s) => !skipped.has(s.id));
  current = fresh[0] || null;
  const L = t();
  if (!current) {
    const nSkipped = list.length;
    box.hidden = !nSkipped && !undoStack.length;
    box.innerHTML = (nSkipped ? `<div class="sg"><p>${esc(fmt(L.skippedLeft, { n: nSkipped }))}</p><button class="txt" id="unskip">${esc(L.showSkipped)}</button></div>` : '') + undoBar();
    $('#unskip') && ($('#unskip').onclick = () => { skipped.clear(); refreshAssistant(); });
    bindUndo(box); return;
  }
  box.hidden = false;
  const showLegend = !localStorage.getItem('klicks-legend');
  box.innerHTML = `<div class="sg" data-id="${esc(current.id)}">
    <div class="sg-t"><span class="sg-n">${fresh.indexOf(current) + 1}/${fresh.length}</span><p>${esc(current.text[lang])}</p></div>
    ${altChips(current, 'cur')}
    <div class="sg-a">${actionButtons('cur')}</div>
    ${showLegend ? `<p class="legend">${esc(L.legend)}</p>` : ''}
  </div>${undoBar()}`;
  $$('[data-act]', box).forEach((b) => b.onclick = () => (localStorage.setItem('klicks-legend', '1'), act(b.dataset.act, current, +($(`input[name="alt-cur"]:checked`, box)?.value || 0))));
  bindUndo(box); bindTooltips(box);
}
function altChips(s, key) {
  if (s.alts.length === 1) return `<p class="alt1">→ ${esc(s.alts[0].label[lang])}</p>`;
  return `<div class="alts" role="radiogroup">${s.alts.map((a, i) => `<label class="alt"><input type="radio" name="alt-${key}" value="${i}" ${i === 0 ? 'checked' : ''}>${a.swatch ? `<i style="background:${a.swatch}"></i>` : ''}${esc(a.label[lang])}</label>`).join('')}</div>`;
}
function actionButtons(key, withSkip = true) {
  const L = t();
  return `<button class="act ok" data-act="apply" data-k="${key}" aria-label="${esc(L.apply)}" data-tip="${esc(L.apply)}">✓</button>
    <button class="act no" data-act="cancel" data-k="${key}" aria-label="${esc(L.cancel)}" data-tip="${esc(L.cancel)}">✕</button>
    ${withSkip ? `<button class="act sk" data-act="skip" data-k="${key}" aria-label="${esc(L.skip)}" data-tip="${esc(L.skip)}">→</button>` : ''}`;
}
function undoBar() {
  if (!undoStack.length) return '';
  return `<div class="undo"><span>${esc(t().applied)}</span><button class="txt" id="undo">↶ ${esc(t().undo)}</button></div>`;
}
function bindUndo(box) { $('#undo', box) && ($('#undo', box).onclick = undo); }
function act(kind, s, altIdx) {
  if (!s) return;
  if (kind === 'apply') {
    const patch = s.alts[altIdx].patch, prev = {};
    Object.keys(patch).forEach((p) => { prev[p] = clone(getPath(cfg, p) ?? null); });
    Object.entries(patch).forEach(([p, v]) => setPath(cfg, p, clone(v)));
    undoStack.push({ id: s.id, prev }); applied.add(s.id); skipped.delete(s.id);
    toast(t().applied);
    return changed(true);
  }
  if (kind === 'cancel') { dismissed.add(s.id); skipped.delete(s.id); saveDraft(); }
  if (kind === 'skip') skipped.add(s.id);
  refreshAssistant();
}
function undo() {
  const u = undoStack.pop(); if (!u) return;
  Object.entries(u.prev).forEach(([p, v]) => setPath(cfg, p, v));
  applied.delete(u.id);
  changed(true);
}

// ---------- Design Review ----------
function renderReview() {
  const box = $('#review'); if (!box) return;
  const list = allSuggestions();
  box.innerHTML = list.length ? list.map((s, i) => `<div class="sg rv" data-i="${i}"><p>${esc(s.text[lang])}</p>${altChips(s, 'rv' + i)}<div class="sg-a">${actionButtons('rv' + i, false).replace(/data-act=/g, 'data-rv=')}</div></div>`).join('')
    : `<p class="ok-msg">✓ ${esc(t().reviewOk)}</p>`;
  box._list = list;
  bindTooltips(box);
}
function reviewAction(b) {
  const wrap = b.closest('.rv'), i = +wrap.dataset.i, s = $('#review')._list[i];
  const alt = +($(`input[name="alt-rv${i}"]:checked`, wrap)?.value || 0);
  act(b.dataset.rv, s, alt);
}
async function runScaleCheck() {
  const html = cardHTML(), res = [];
  for (const [w, h] of T.testViewports) {
    const f = document.createElement('iframe');
    f.style.cssText = `position:absolute;left:-9999px;top:0;width:${w}px;height:${h}px;border:0`;
    f.srcdoc = html; document.body.appendChild(f);
    await new Promise((r) => { f.onload = r; });
    await (f.contentDocument.fonts?.ready || Promise.resolve());
    f.contentWindow.dispatchEvent(new Event('resize'));
    const s = f.contentWindow.__kcScale || 1;
    const overflowX = f.contentDocument.documentElement.scrollWidth > w;
    res.push({ w, h, s, overflowX }); f.remove();
  }
  const M = T.card.minScale;
  // 320×568 is a known edge case (master card does not fit there either); warn on the others.
  const below = res.filter((r) => r.s <= M + 1e-3 && !(r.w === 320)).map((r) => `${r.w}×${r.h}`);
  scaleInfo = below.length ? { below: below.join(', '), key: below.join(',') + ':' + JSON.stringify(cfg).length } : null;
  const ul = $('#screens');
  if (ul) ul.innerHTML = res.map((r) => `<li class="${r.s <= M + 1e-3 ? 'warn' : ''}">${esc(fmt(t().scaleAt, { w: r.w, h: r.h, s: r.s.toFixed(2) }))}${r.s <= M + 1e-3 ? ' — ' + esc(fmt(t().belowMin, { m: M })) : ''}${r.overflowX ? ' ⚠ overflow-x' : ''}</li>`).join('');
  refreshAssistant();
}

// ---------- products & checkout ----------
const giftWanted = () => !!order.nfcColor;
const extrasTotal = () => products.reduce((a, p) => a + (order.qty[p.id] || 0) * p.price, 0);
const needsShipping = () => giftWanted() || products.some((p) => (order.qty[p.id] || 0) > 0);
const zone = () => zones.find((z) => z.id === order.zoneId);
const shippingCost = () => (needsShipping() ? zone()?.rate || 0 : 0);
const total = () => (S.card_price || 0) + extrasTotal() + shippingCost();
const m = (p) => money(p, S.currency || 'GBP', lang);

function summaryHTML() {
  const L = t();
  const lines = [[L.digitalCard, S.card_price]];
  products.forEach((p) => { const q = order.qty[p.id] || 0; if (q) lines.push([`${q} × ${p['name_' + lang]}`, q * p.price]); });
  if (giftWanted()) lines.push([fmt(L.giftCards, { n: S.nfc_free_qty }) + ` (${L[order.nfcColor]})`, 0]);
  lines.push([L.shipping + (needsShipping() && zone() ? ` · ${zone().label}` : ''), needsShipping() ? shippingCost() : null]);
  return `<table class="sum"><caption>${esc(L.summary)}</caption>${lines.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v == null ? esc(L.shippingNone) : m(v)}</td></tr>`).join('')}<tr class="tot"><td>${esc(L.total)}</td><td>${m(total())}</td></tr></table>`;
}
function productsStep() {
  const L = t();
  let h = `<fieldset class="f"><legend>${esc(fmt(L.giftCards, { n: S.nfc_free_qty }))}</legend><div class="seg"><div>${[...(S.nfc_colors || ['white', 'black']), 'none'].map((c) =>
    `<label class="radio"><input type="radio" name="nfc" value="${c}" data-o="nfcColor" data-rr ${(order.nfcColor || 'none') === c ? 'checked' : ''}> ${esc(c === 'none' ? L.noGift : L[c] || c)}</label>`).join('')}</div></div></fieldset>`;
  h += `<h3>${esc(L.extras)}</h3><div class="prods">${products.map((p) => `<div class="prod">
    ${p.photo_url ? `<img src="${esc(p.photo_url)}" alt="">` : `<div class="ph">${iconSVG(p.has_nfc ? 'link' : 'shop', 28)}</div>`}
    <b>${esc(p['name_' + lang])}</b>${p['desc_' + lang] ? `<small>${esc(p['desc_' + lang])}</small>` : ''}
    <span>${m(p.price)} ${esc(L.each)}</span>
    <div class="qty" role="group" aria-label="${esc(L.qty)}"><button type="button" data-qty="${p.id}" data-d="-1" aria-label="−">−</button><output>${order.qty[p.id] || 0}</output><button type="button" data-qty="${p.id}" data-d="1" aria-label="+">+</button></div>
  </div>`).join('')}</div>`;
  if (needsShipping() && zones.length) h += lbl(L.shippingZone, `<select data-o="zoneId" data-rr>${zones.map((z) => `<option value="${esc(z.id)}"${z.id === order.zoneId ? ' selected' : ''}>${esc(z.label)} — ${m(z.rate)}</option>`).join('')}</select>`);
  h += `<div id="sumBox">${summaryHTML()}</div>`;
  return h;
}
function contactEmail() { return order.sameEmail ? cfg.business.email : order.otherEmail; }
function checkoutStep() {
  const L = t(), b = cfg.business;
  if (!order.contactName) order.contactName = b.line1 || b.company;
  if (!order.contactPhone) order.contactPhone = b.phone;
  const slug = slugify(b.line1 || b.company);
  let h = `<h3>${esc(L.contactTitle)}</h3>`;
  h += `<div class="row2">${lbl(L.contactName, `<input data-o="contactName" value="${esc(order.contactName)}" autocomplete="name">`)}${lbl(L.phone, `<input data-o="contactPhone" value="${esc(order.contactPhone)}" type="tel" autocomplete="tel">`)}</div>`;
  if (b.email) h += `<fieldset class="f"><legend>${esc(fmt(L.contactSame, { email: b.email }))}</legend><div class="seg"><div>
    <label class="radio"><input type="radio" name="same" value="true" data-o="sameEmail" data-rr ${order.sameEmail ? 'checked' : ''}> ${esc(L.yes)}</label>
    <label class="radio"><input type="radio" name="same" value="false" data-o="sameEmail" data-rr ${!order.sameEmail ? 'checked' : ''}> ${esc(L.otherEmail)}</label></div></div></fieldset>`;
  else order.sameEmail = false;
  if (!order.sameEmail) h += lbl(L.email, `<input data-o="otherEmail" type="email" value="${esc(order.otherEmail)}" autocomplete="email">`);
  h += `<fieldset class="f"><legend>${esc(L.domainQ)}</legend><div class="seg"><div>
    <label class="radio"><input type="radio" name="dom" value="custom" data-o="domainType" data-rr ${order.domainType === 'custom' ? 'checked' : ''}> ${esc(L.yes)}</label>
    <label class="radio"><input type="radio" name="dom" value="klicks" data-o="domainType" data-rr ${order.domainType !== 'custom' ? 'checked' : ''}> ${esc(L.no)}</label></div></div></fieldset>`;
  h += order.domainType === 'custom'
    ? lbl(L.domainInput, `<input data-o="domain" value="${esc(order.domain)}" placeholder="card.yourbusiness.com" inputmode="url">`) + `<p class="note">${esc(L.domainNote)}</p>`
    : `<p class="note">${esc(fmt(L.willPublish, { url: `${PUBLIC.CARDS_BASE_URL.replace(/^https?:\/\//, '')}/${slug}/` }))}</p>`;
  if (needsShipping()) {
    const a = 'address.';
    h += `<h3>${esc(L.address)}</h3>`
      + lbl(L.addr1, `<input data-o="${a}line1" value="${esc(order.address.line1)}" autocomplete="address-line1">`)
      + lbl(L.addr2, `<input data-o="${a}line2" value="${esc(order.address.line2)}" autocomplete="address-line2">`)
      + `<div class="row2">${lbl(L.city, `<input data-o="${a}city" value="${esc(order.address.city)}" autocomplete="address-level2">`)}${lbl(L.postcode, `<input data-o="${a}postcode" value="${esc(order.address.postcode)}" autocomplete="postal-code">`)}</div>`
      + lbl(L.country, `<input value="${esc(zone()?.country || S.ship_country)}" disabled>`);
  }
  h += lbl(L.notes, `<textarea data-o="notes" rows="2" maxlength="1000">${esc(order.notes)}</textarea>`);
  h += `<div id="sumBox">${summaryHTML()}</div>`;
  h += `<label class="chk terms"><input type="checkbox" data-o="terms" ${order.terms ? 'checked' : ''}> ${fmt(esc(L.terms), { terms: `<a href="${esc(S.terms_url)}" target="_blank" rel="noopener">${esc(L.termsLink)}</a>` })}</label>
    <p class="note"><a href="${esc(S.privacy_url)}" target="_blank" rel="noopener">${esc(L.privacy)}</a></p>`;
  h += `<p id="err" class="err" role="alert"></p><button type="button" class="primary big" id="pay" ${order.terms ? '' : 'disabled'}>${esc(fmt(L.pay, { total: m(total()) }))}</button>`;
  if (!hasBackend()) h += `<p class="note">${esc(L.demo)}</p>`;
  return h;
}
function refreshCheckout() {
  const p = $('#pay'); if (p) { p.disabled = !order.terms; p.textContent = fmt(t().pay, { total: m(total()) }); }
  const s = $('#sumBox'); if (s) s.innerHTML = summaryHTML();
}
function validateOrder() {
  const L = t(), miss = [];
  if (!cfg.business.line1 && !cfg.business.company) miss.push(L.line1);
  if (!order.contactName) miss.push(L.contactName);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contactEmail() || '')) miss.push(L.email);
  if (order.domainType === 'custom' && !/^(?!-)([a-z0-9-]+\.)+[a-z]{2,}$/i.test((order.domain || '').trim())) miss.push(L.domainInput);
  if (needsShipping() && (!order.address.line1 || !order.address.city || !order.address.postcode)) miss.push(L.address);
  if (!order.terms) miss.push(L.termsLink);
  return miss;
}
async function pay() {
  const miss = validateOrder();
  if (miss.length) { $('#err').textContent = fmt(t().errRequired, { f: miss.join(', ') }); return; }
  if (!hasBackend()) { $('#err').textContent = t().demo; return; }
  const btn = $('#pay'); btn.disabled = true; btn.textContent = t().paying;
  try {
    const { url } = await callFn('create-checkout', {
      config: cfg, lang,
      contact: { name: order.contactName, email: contactEmail(), phone: order.contactPhone, company: cfg.business.company },
      domain: { type: order.domainType, value: order.domainType === 'custom' ? order.domain.trim().toLowerCase() : null },
      nfc: { color: order.nfcColor || null },
      items: Object.entries(order.qty).filter(([, q]) => q > 0).map(([product_id, quantity]) => ({ product_id, quantity })),
      shipping: needsShipping() ? { zone_id: order.zoneId, address: { ...order.address, country: zone()?.country || S.ship_country } } : null,
      terms: { accepted: true, version: S.terms_version, lang },
      notes: order.notes,
      return_url: location.origin + location.pathname
    });
    location.href = url;
  } catch (e) { $('#err').textContent = e.message; btn.disabled = false; refreshCheckout(); }
}

// ---------- edit link ----------
function editStep() {
  const L = t(), E = L.edit, i = editInfo;
  let h = `<p>${esc(i.free.left > 0 ? fmt(E.free, { n: i.free.left, date: new Date(i.free.until).toLocaleDateString(lang) }) : fmt(E.paid, { fee: i.fee ? m(i.fee) : '—' }))}</p>`;
  h += lbl(L.notes, `<textarea data-o="notes" rows="3" maxlength="1000">${esc(order.notes)}</textarea>`);
  h += `<p id="err" class="err" role="alert"></p><button class="primary big" id="submitChange">${esc(E.submit)}</button>`;
  h += `<p class="note"><button class="txt" id="dataReq">${esc(E.dataReq)}</button></p>`;
  return h;
}
async function submitChange() {
  const btn = $('#submitChange'); btn.disabled = true;
  try {
    const r = await callFn('edit-order', { token: params.get('token'), config: cfg, notes: order.notes, return_url: location.href.split('#')[0] });
    if (r.url) location.href = r.url; else { $('#panel').innerHTML = `<h2>✓</h2><p>${esc(t().edit.sent)}</p>`; }
  } catch (e) { $('#err').textContent = e.message; btn.disabled = false; }
}
async function dataRequest() {
  const kind = confirm(lang === 'es' ? '¿Aceptar = copia de mis datos · Cancelar = borrado?' : 'OK = copy of my data · Cancel = deletion?') ? 'access' : 'erasure';
  try { await callFn('edit-order', { token: params.get('token'), action: 'data_request', kind }); toast('✓'); } catch (e) { toast(e.message); }
}

// ---------- admin save ----------
async function adminSave() {
  const id = params.get('admin'), changeId = params.get('change'), msg = $('#saveMsg');
  const c = clone(cfg);
  for (const k of ['banner', 'avatar']) {
    const v = c[k].image;
    if (v && v.startsWith('data:')) {
      const blob = await (await fetch(v)).blob(), ext = blob.type.split('/')[1];
      const path = `${id}/${k}-${Date.now()}.${ext}`;
      const { error } = await sb.storage.from('order-assets').upload(path, blob, { contentType: blob.type });
      if (error) { msg.textContent = error.message; return; }
      c[k].image = 'storage:' + path;
    }
  }
  const q = changeId ? sb.from('changes').update({ config: c }).eq('id', changeId) : sb.from('orders').update({ config: c }).eq('id', id);
  const { error } = await q;
  msg.textContent = error ? error.message : t().admin.saved + ' ✓';
}

// ---------- misc UI ----------
function renderThanks() {
  renderShell();
  $('#panel').innerHTML = `<h2>✓ ${esc(t().thanks)}</h2><p>${esc(PUBLIC.CONTACT_EMAIL)}</p>`;
  $('#steps').innerHTML = ''; $('#assist').hidden = true; updatePreview();
}
function renderFatal(msg) { $('#app').innerHTML = `<div class="fatal"><h1>Klicks</h1><p>${esc(msg)}</p><p><a href="mailto:${PUBLIC.CONTACT_EMAIL}">${PUBLIC.CONTACT_EMAIL}</a></p></div>`; }
let toastT;
function toast(s) { const el = $('#toast'); if (!el) return; el.textContent = s; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2200); }

// Icon buttons: name on hover (title-like tooltip) and on long-press on touch screens.
function bindTooltips(root) {
  $$('[data-tip]', root).forEach((el) => {
    if (el._tip) return; el._tip = true;
    const tip = $('#tip');
    const show = () => { const r = el.getBoundingClientRect(); tip.textContent = el.dataset.tip; tip.style.left = (r.left + r.width / 2) + 'px'; tip.style.top = (r.top - 8 + window.scrollY) + 'px'; tip.classList.add('on'); };
    const hide = () => tip.classList.remove('on');
    el.addEventListener('mouseenter', show); el.addEventListener('mouseleave', hide); el.addEventListener('focus', show); el.addEventListener('blur', hide);
    let timer, long = false;
    el.addEventListener('touchstart', () => { long = false; timer = setTimeout(() => { long = true; show(); }, 450); }, { passive: true });
    el.addEventListener('touchend', (e) => { clearTimeout(timer); if (long) { e.preventDefault(); setTimeout(hide, 900); } });
    el.addEventListener('contextmenu', (e) => { if (long) e.preventDefault(); });
  });
}

boot().catch((e) => { console.error(e); renderFatal(e.message); });
