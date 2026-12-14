// Klicks admin panel — Supabase login (single admin profile, full permissions), RLS does the protecting.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { PUBLIC, functionsUrl, money, slugify } from '../shared/config.js';
import { renderCard, renderVCard } from '../shared/card-renderer.js';

const sb = createClient(PUBLIC.SUPABASE_URL || 'http://localhost', PUBLIC.SUPABASE_ANON_KEY || 'demo');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = localStorage.getItem('klicks-admin-lang') || 'es';
let T = null;

const A = {
  es: { orders: 'Pedidos', customers: 'Clientes', products: 'Productos', settings: 'Configuración', audit: 'Registro', logout: 'Salir', search: 'Buscar…', all: 'Todos',
    client: 'Cliente', company: 'Empresa', date: 'Fecha', status: 'Estado', amount: 'Importe', domain: 'Dominio', klicksSub: 'Subdominio Klicks', custom: 'Propio',
    S: { pending_payment: 'Pago pendiente', new_paid: 'Nuevo y pagado', in_review: 'En revisión', awaiting_changes: 'Esperando ajustes', published: 'Publicado', cancelled: 'Cancelado' },
    SH: { not_required: 'Sin envío', pending: 'Pendiente de preparar', nfc_programmed: 'NFC programado', shipped: 'Enviado', delivered: 'Entregado' },
    CH: { pending_payment: 'Pago pendiente', pending_review: 'Por revisar', approved: 'Aprobado', published: 'Publicado', rejected: 'Rechazado' },
    edit: 'Editar en el builder', publish: 'Publicar', republish: 'Volver a publicar', cancelOrder: 'Cancelar pedido', save: 'Guardar', saved: 'Guardado',
    data: 'Datos', notesClient: 'Notas del cliente', notesAdmin: 'Notas internas', images: 'Imágenes', payment: 'Pago', physical: 'Productos físicos', shipping: 'Envío',
    nfcGift: 'Tarjetas NFC de regalo', none: 'No las quiere', address: 'Dirección', tracking: 'Nº de seguimiento', markShipped: 'Marcar enviado y avisar',
    dns: 'DNS del dominio propio', checkDomain: 'Comprobar dominio', changes: 'Solicitudes de cambio', noChanges: 'Sin cambios', publishChange: 'Publicar este cambio', reject: 'Rechazar', view: 'Ver',
    slug: 'Carpeta (slug)', url: 'URL publicada', terms: 'Términos aceptados', token: 'Enlace de edición', revoke: 'Revocar enlace', unpublish: 'Despublicar',
    confirmCancel: '¿Cancelar este pedido? (el reembolso se hace desde Stripe)', confirmPublish: '¿Publicar ahora? Se enviará el email al cliente.',
    history: 'Historial', export: 'Exportar datos (JSON)', erase: 'Borrar todos sus datos', confirmErase: 'Esto despublica sus tarjetas y borra TODOS sus datos e imágenes. No se puede deshacer. ¿Continuar?',
    addProduct: 'Añadir producto', name: 'Nombre', desc: 'Descripción', price: 'Precio (£)', photo: 'Foto', active: 'Activo', nfc: 'Lleva NFC', order: 'Orden',
    general: 'General', ship: 'Envíos', brand: 'Marca y Design System', security: 'Seguridad', zones: 'Zonas de envío', addZone: 'Añadir zona', country: 'País', zone: 'Zona', carrier: 'Transportista', rate: 'Tarifa (£)', cities: 'Ciudades (separadas por coma)',
    mfa: 'Exigir 2FA (app de autenticación) a las administradoras', enrollMfa: 'Configurar mi 2FA', retention: 'Plazos de borrado (días)', purge: 'Ejecutar limpieza ahora',
    when: 'Cuándo', who: 'Quién', action: 'Acción', what: 'Qué', login: 'Entrar', email: 'Email', password: 'Contraseña', code: 'Código de 6 dígitos', verify: 'Verificar',
    noBackend: 'Falta configurar SUPABASE_URL y SUPABASE_ANON_KEY en app/shared/config.js', notAdmin: 'Esta cuenta no es administradora.',
    scanQr: 'Escanea este QR con tu app de autenticación y escribe el código.' },
  en: { orders: 'Orders', customers: 'Customers', products: 'Products', settings: 'Settings', audit: 'Audit log', logout: 'Log out', search: 'Search…', all: 'All',
    client: 'Client', company: 'Company', date: 'Date', status: 'Status', amount: 'Amount', domain: 'Domain', klicksSub: 'Klicks subdomain', custom: 'Own',
    S: { pending_payment: 'Payment pending', new_paid: 'New & paid', in_review: 'In review', awaiting_changes: 'Waiting for client', published: 'Published', cancelled: 'Cancelled' },
    SH: { not_required: 'No shipping', pending: 'To prepare', nfc_programmed: 'NFC programmed', shipped: 'Shipped', delivered: 'Delivered' },
    CH: { pending_payment: 'Payment pending', pending_review: 'To review', approved: 'Approved', published: 'Published', rejected: 'Rejected' },
    edit: 'Edit in builder', publish: 'Publish', republish: 'Publish again', cancelOrder: 'Cancel order', save: 'Save', saved: 'Saved',
    data: 'Details', notesClient: 'Client notes', notesAdmin: 'Internal notes', images: 'Images', payment: 'Payment', physical: 'Physical products', shipping: 'Shipping',
    nfcGift: 'Free NFC cards', none: 'Not wanted', address: 'Address', tracking: 'Tracking number', markShipped: 'Mark shipped & notify',
    dns: 'Custom domain DNS', checkDomain: 'Check domain', changes: 'Change requests', noChanges: 'No changes', publishChange: 'Publish this change', reject: 'Reject', view: 'View',
    slug: 'Folder (slug)', url: 'Published URL', terms: 'Terms accepted', token: 'Edit link', revoke: 'Revoke link', unpublish: 'Unpublish',
    confirmCancel: 'Cancel this order? (refunds are made in Stripe)', confirmPublish: 'Publish now? The client will be emailed.',
    history: 'History', export: 'Export data (JSON)', erase: 'Erase all their data', confirmErase: 'This unpublishes their cards and deletes ALL their data and images. It cannot be undone. Continue?',
    addProduct: 'Add product', name: 'Name', desc: 'Description', price: 'Price (£)', photo: 'Photo', active: 'Active', nfc: 'Has NFC', order: 'Order',
    general: 'General', ship: 'Shipping', brand: 'Brand & Design System', security: 'Security', zones: 'Shipping zones', addZone: 'Add zone', country: 'Country', zone: 'Zone', carrier: 'Carrier', rate: 'Rate (£)', cities: 'Cities (comma separated)',
    mfa: 'Require 2FA (authenticator app) for admins', enrollMfa: 'Set up my 2FA', retention: 'Deletion periods (days)', purge: 'Run clean-up now',
    when: 'When', who: 'Who', action: 'Action', what: 'What', login: 'Log in', email: 'Email', password: 'Password', code: '6-digit code', verify: 'Verify',
    noBackend: 'Set SUPABASE_URL and SUPABASE_ANON_KEY in app/shared/config.js', notAdmin: 'This account is not an admin.',
    scanQr: 'Scan this QR with your authenticator app and enter the code.' },
};
const t = () => A[lang];
const fmtDate = (d) => (d ? new Date(d).toLocaleString(lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const m = (p, cur = 'GBP') => money(p, cur, lang);
const st = (s, map = 'S') => `<span class="st ${esc(s)}">${esc(t()[map][s] || s)}</span>`;
let toastT;
const toast = (s, bad) => { const e = $('#toast'); e.textContent = s; e.style.background = bad ? '#b00020' : '#000'; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600); };
const check = ({ error, data }) => { if (error) { toast(error.message, true); throw error; } return data; };

async function fn(name, body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(functionsUrl(name), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: PUBLIC.SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { toast(d.error || r.statusText, true); throw new Error(d.error); }
  return d;
}

// ------------------------------------------------------------ auth (+ optional MFA)
async function boot() {
  if (!PUBLIC.SUPABASE_URL) { $('#app').innerHTML = `<div class="login"><h1>Klicks</h1><p class="err">${esc(t().noBackend)}</p></div>`; return; }
  T = await fetch('../shared/design-tokens.json').then((r) => r.json());
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginView();
  if (!(await mfaGate())) return;
  const { data: me } = await sb.from('admins').select('user_id').eq('user_id', session.user.id).maybeSingle();
  if (!me) { $('#app').innerHTML = `<div class="login"><p class="err">${esc(t().notAdmin)}</p><button class="btn" id="lo">${esc(t().logout)}</button></div>`; $('#lo').onclick = logout; return; }
  const { data: ov } = await sb.from('settings').select('value').eq('key', 'design_tokens').maybeSingle();
  if (ov?.value) T = deepMerge(T, ov.value);
  const next = new URLSearchParams(location.search).get('next');
  if (next && next.startsWith(location.origin)) { location.href = next; return; }
  window.onhashchange = route; route();
}
function deepMerge(a, b) { if (!b || typeof b !== 'object' || Array.isArray(b)) return b ?? a; const o = { ...a }; for (const k of Object.keys(b)) o[k] = deepMerge(a?.[k], b[k]); return o; }
function loginView() {
  $('#app').innerHTML = `<form class="login" id="lf"><h1>Klicks · Panel</h1>
    <input type="email" id="em" placeholder="${esc(t().email)}" autocomplete="username" required>
    <input type="password" id="pw" placeholder="${esc(t().password)}" autocomplete="current-password" required>
    <button class="btn p">${esc(t().login)}</button><p class="err" id="le"></p></form>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: $('#em').value, password: $('#pw').value });
    if (error) $('#le').textContent = error.message; else boot();
  };
}
async function mfaGate(force = false) {
  const { data: req } = await sb.from('settings').select('value').eq('key', 'require_mfa').maybeSingle();
  if (!req?.value && !force) return true;
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel === 'aal2' && !force) return true;
  const { data: f } = await sb.auth.mfa.listFactors();
  let factor = f.totp.find((x) => x.status === 'verified'), qr = '';
  if (!factor) {
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Klicks admin ' + Date.now() });
    if (error) { toast(error.message, true); return false; }
    factor = data; qr = data.totp.qr_code;
  } else if (force) return toast('2FA ✓'), true;
  return new Promise((resolve) => {
    $('#app').innerHTML = `<form class="login" id="mf"><h1>2FA</h1>${qr ? `<p class="muted">${esc(t().scanQr)}</p><img src="${qr}" alt="QR" width="200">` : ''}
      <input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="${esc(t().code)}" required><button class="btn p">${esc(t().verify)}</button><p class="err" id="me"></p></form>`;
    $('#mf').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: $('#code').value.trim() });
      if (error) $('#me').textContent = error.message; else { resolve(true); if (force) route(); }
    };
  });
}
async function logout() { await sb.auth.signOut(); location.hash = ''; boot(); }

// ------------------------------------------------------------ layout & routing
async function shell(active, content) {
  const { count } = await sb.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'new_paid');
  const { count: chc } = await sb.from('changes').select('id', { count: 'exact', head: true }).eq('status', 'pending_review');
  const { data: { user } } = await sb.auth.getUser();
  const nav = [['orders', t().orders, count], ['customers', t().customers], ['products', t().products], ['settings', t().settings], ['audit', t().audit]];
  $('#app').innerHTML = `<div class="shell"><nav class="side"><div class="logo"><i></i>Klicks</div>
    ${nav.map(([k, l, n]) => `<a href="#/${k}" class="${active === k ? 'on' : ''}">${esc(l)}${n ? `<span class="b">${n}</span>` : ''}${k === 'orders' && chc ? `<span class="b" title="${esc(t().changes)}">Δ${chc}</span>` : ''}</a>`).join('')}
    <div class="foot">${esc(user?.email)}<br><button id="lng">${lang === 'es' ? 'EN' : 'ES'}</button> <button id="lo">${esc(t().logout)}</button></div></nav>
    <main id="main">${content}</main></div><div id="toast" class="toast"></div>`;
  $('#lo').onclick = logout;
  $('#lng').onclick = () => { lang = lang === 'es' ? 'en' : 'es'; localStorage.setItem('klicks-admin-lang', lang); route(); };
}
function route() {
  const [, view, id] = (location.hash || '#/orders').split('/');
  ({ orders: ordersView, order: () => orderView(id), customers: customersView, customer: () => customerView(id), products: productsView, settings: settingsView, audit: auditView }[view] || ordersView)();
}

// ------------------------------------------------------------ orders
async function ordersView() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const status = q.get('status') || '', search = q.get('q') || '';
  let query = sb.from('orders').select('id, created_at, status, amount_total, currency, domain_type, custom_domain, slug, customers(name, company, email)').order('created_at', { ascending: false }).limit(300);
  if (status) query = query.eq('status', status); else query = query.neq('status', 'pending_payment');
  const rows = check(await query).filter((o) => !search || JSON.stringify([o.customers, o.slug, o.custom_domain]).toLowerCase().includes(search.toLowerCase()));
  await shell('orders', `<h1>${esc(t().orders)}</h1><div class="card">
    <div class="bar"><input id="q" value="${esc(search)}" placeholder="${esc(t().search)}" type="search">
    <select id="fs"><option value="">${esc(t().all)}</option>${Object.entries(t().S).map(([k, l]) => `<option value="${k}" ${k === status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    <table><thead><tr><th>${esc(t().client)}</th><th>${esc(t().company)}</th><th>${esc(t().date)}</th><th>${esc(t().status)}</th><th>${esc(t().amount)}</th><th>${esc(t().domain)}</th></tr></thead>
    <tbody>${rows.map((o) => `<tr class="click" data-id="${o.id}"><td>${esc(o.customers?.name)}</td><td>${esc(o.customers?.company || '—')}</td><td>${fmtDate(o.created_at)}</td><td>${st(o.status)}</td><td>${m(o.amount_total, o.currency)}</td><td>${o.domain_type === 'custom' ? esc(o.custom_domain) : esc(t().klicksSub)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">—</td></tr>'}</tbody></table></div>`);
  const go = () => { location.hash = `#/orders?status=${$('#fs').value}&q=${encodeURIComponent($('#q').value)}`; };
  $('#fs').onchange = go; $('#q').onchange = go;
  $$('tr[data-id]').forEach((r) => r.onclick = () => { location.hash = '#/order/' + r.dataset.id; });
}

async function signed(path) { const { data } = await sb.storage.from('order-assets').createSignedUrl(path, 3600); return data?.signedUrl || ''; }
async function previewHTML(config) {
  const urls = {};
  for (const k of ['banner', 'avatar']) { const r = config?.[k]?.image; if (r?.startsWith('storage:')) urls[r] = await signed(r.slice(8)); }
  return { html: renderCard(config, T, { resolveImage: (r) => urls[r] || r, vcardHref: 'data:text/vcard,' + encodeURIComponent(renderVCard(config)) }), urls };
}

async function orderView(id) {
  const o = check(await sb.from('orders').select('*, customers(*), order_items(*), shipping_zones(*), changes(*)').eq('id', id).single());
  const { html, urls } = await previewHTML(o.config);
  const L = t(), a = o.shipping_address || {};
  const G = (check(await sb.from('settings').select('value').eq('key', 'github').maybeSingle()) || {}).value || {};
  const pagesHost = G.pages_host || (G.owner ? `${G.owner.toLowerCase()}.github.io` : '<owner>.github.io');
  const changes = (o.changes || []).sort((x, y) => y.created_at.localeCompare(x.created_at));
  const builder = `../?admin=${o.id}`;
  await shell('orders', `<p><a href="#/orders">← ${esc(L.orders)}</a></p>
  <h1>${esc(o.customers?.name)} ${st(o.status)}</h1>
  <div class="grid"><div><iframe class="pv" srcdoc="${esc(html)}" title="Preview"></iframe></div><div>
   <div class="card"><h2>${esc(L.status)}</h2><div class="row">
     <select id="status">${Object.entries(L.S).map(([k, l]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
     <button class="btn" id="saveStatus">${esc(L.save)}</button>
     <a class="btn" href="${builder}">✎ ${esc(L.edit)}</a>
     <button class="btn d" id="cancel" ${o.status === 'cancelled' ? 'disabled' : ''}>${esc(L.cancelOrder)}</button></div>
    <div class="row" style="margin-top:12px">${o.domain_type === 'klicks' ? `<label class="f"><span>${esc(L.slug)}</span><input id="slug" value="${esc(o.slug || slugify(o.config.business?.line1 || o.config.business?.company))}"></label>` : ''}
     <button class="btn p" id="publish" ${!o.paid_at || o.status === 'cancelled' ? 'disabled' : ''}>🚀 ${esc(o.published_url ? L.republish : L.publish)}</button>
     ${o.published_url ? `<button class="btn" id="unpub">${esc(L.unpublish)}</button>` : ''}</div>
    ${o.published_url ? `<p>${esc(L.url)}: <a href="${esc(o.published_url)}" target="_blank" rel="noopener">${esc(o.published_url)}</a></p>` : ''}</div>

   <div class="card"><h2>${esc(L.data)}</h2><dl class="kv">
    <dt>${esc(L.client)}</dt><dd><a href="#/customer/${o.customer_id}">${esc(o.customers?.name)}</a> · ${esc(o.customers?.company || '')}</dd>
    <dt>${esc(L.email)}</dt><dd>${esc(o.contact_email)}</dd><dt>Tel.</dt><dd>${esc(o.customers?.phone || '—')}</dd>
    <dt>${esc(L.date)}</dt><dd>${fmtDate(o.created_at)}</dd><dt>Idioma</dt><dd>${esc(o.lang.toUpperCase())}</dd>
    <dt>${esc(L.terms)}</dt><dd>${esc(o.terms_version)} · ${fmtDate(o.terms_accepted_at)} · ${esc(o.terms_lang.toUpperCase())}</dd>
    <dt>${esc(L.token)}</dt><dd>${o.edit_token_hash ? (o.edit_token_revoked ? '✕' : '✓') + ` <button class="btn" id="revoke" ${o.edit_token_revoked ? 'disabled' : ''}>${esc(L.revoke)}</button>` : '—'}</dd>
    <dt>${esc(L.notesClient)}</dt><dd>${esc(o.client_notes || '—')}</dd></dl>
    <label class="f"><span>${esc(L.notesAdmin)}</span><textarea id="anotes" rows="2">${esc(o.admin_notes || '')}</textarea></label><button class="btn" id="saveNotes">${esc(L.save)}</button>
    ${Object.keys(urls).length ? `<h2 style="margin-top:14px">${esc(L.images)}</h2><div class="imgs">${Object.values(urls).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt=""></a>`).join('')}</div>` : ''}</div>

   <div class="card"><h2>${esc(L.payment)}</h2><dl class="kv">
    <dt>${esc(L.amount)}</dt><dd><b>${m(o.amount_total, o.currency)}</b> (tarjeta ${m(o.card_price)} + extras ${m(o.extras_total)} + envío ${m(o.shipping_cost)})</dd>
    <dt>Pagado</dt><dd>${fmtDate(o.paid_at)}</dd>
    <dt>Stripe</dt><dd>${o.stripe_payment_intent ? `<a href="https://dashboard.stripe.com/payments/${esc(o.stripe_payment_intent)}" target="_blank" rel="noopener">${esc(o.stripe_payment_intent)}</a>` : '—'}</dd></dl></div>

   <div class="card"><h2>${esc(L.physical)}</h2><dl class="kv">
    <dt>${esc(L.nfcGift)}</dt><dd>${o.nfc_color ? `${o.nfc_free_qty} × ${esc(o.nfc_color)}` : esc(L.none)}</dd>
    ${(o.order_items || []).map((i) => `<dt>${i.quantity} ×</dt><dd>${esc(lang === 'es' ? i.name_es : i.name_en)} · ${m(i.unit_price)}${i.has_nfc ? ' · NFC' : ''}</dd>`).join('')}
    <dt>${esc(L.shipping)}</dt><dd>${o.shipping_zones ? esc(`${o.shipping_zones.zone} — ${o.shipping_zones.carrier}`) : '—'}</dd>
    <dt>${esc(L.address)}</dt><dd>${o.shipping_address ? esc([a.name, a.line1, a.line2, a.city, a.postcode, a.country].filter(Boolean).join(', ')) : '—'}</dd></dl>
    ${o.shipping_status !== 'not_required' ? `<div class="row" style="margin-top:10px"><select id="shipst">${Object.entries(L.SH).filter(([k]) => k !== 'not_required').map(([k, l]) => `<option value="${k}" ${k === o.shipping_status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><button class="btn" id="saveShip">${esc(L.save)}</button>
     <input id="track" placeholder="${esc(L.tracking)}" value="${esc(o.tracking_number || '')}"><button class="btn p" id="shipNow">${esc(L.markShipped)}</button></div>` : ''}</div>

   ${o.domain_type === 'custom' ? `<div class="card"><h2>${esc(L.dns)}</h2><p><b>${esc(o.custom_domain)}</b> — ${esc(o.domain_status || '—')}</p><div id="dnsRecs"></div><button class="btn" id="chkDom" ${o.domain_repo ? '' : 'disabled'}>${esc(L.checkDomain)}</button></div>` : ''}

   <div class="card"><h2>${esc(L.changes)}</h2>${changes.length ? `<table>${changes.map((c) => `<tr><td>${fmtDate(c.created_at)}</td><td>${st(c.status, 'CH')}</td><td>${c.is_free ? 'Gratis' : m(c.amount)}</td><td>${esc(c.client_notes || '')}</td>
     <td><button class="btn" data-chview="${c.id}">${esc(L.view)}</button> <a class="btn" href="../?admin=${o.id}&change=${c.id}">✎</a>
     ${['pending_review', 'approved'].includes(c.status) ? `<button class="btn p" data-chpub="${c.id}">${esc(L.publishChange)}</button> <button class="btn d" data-chrej="${c.id}">${esc(L.reject)}</button>` : ''}</td></tr>`).join('')}</table>` : `<p class="muted">${esc(L.noChanges)}</p>`}</div>
  </div></div>`);

  const upd = async (patch, msg = L.saved) => { check(await sb.from('orders').update(patch).eq('id', o.id)); toast(msg); };
  $('#saveStatus').onclick = async () => { await upd({ status: $('#status').value }); route(); };
  $('#cancel').onclick = async () => { if (confirm(L.confirmCancel)) { await upd({ status: 'cancelled' }); route(); } };
  $('#saveNotes').onclick = () => upd({ admin_notes: $('#anotes').value });
  $('#publish').onclick = async (e) => {
    if (!confirm(L.confirmPublish)) return;
    e.target.disabled = true;
    try { const r = await fn('publish-card', { order_id: o.id, slug: $('#slug')?.value }); toast('✓ ' + r.url); route(); } finally { e.target.disabled = false; }
  };
  $('#unpub') && ($('#unpub').onclick = async () => { if (confirm(L.unpublish + '?')) { await fn('admin-tools', { action: 'unpublish', order_id: o.id }); route(); } });
  $('#revoke') && ($('#revoke').onclick = async () => { await fn('admin-tools', { action: 'revoke_token', order_id: o.id }); route(); });
  $('#saveShip') && ($('#saveShip').onclick = async () => { const s = $('#shipst').value; await upd({ shipping_status: s, ...(s === 'delivered' ? { delivered_at: new Date().toISOString() } : {}) }); route(); });
  $('#shipNow') && ($('#shipNow').onclick = async () => { await fn('admin-tools', { action: 'ship', order_id: o.id, tracking: $('#track').value }); route(); });
  if ($('#dnsRecs')) {
    const recs = dnsRecords(o.custom_domain, pagesHost);
    $('#dnsRecs').innerHTML = `<table><tr><th>Tipo</th><th>Host</th><th>Valor</th></tr>${recs.map((r) => `<tr><td>${r.type}</td><td><code>${esc(r.host)}</code></td><td><code>${esc(r.value)}</code></td></tr>`).join('')}</table>`;
    $('#chkDom').onclick = async () => { const r = await fn('admin-tools', { action: 'domain_status', order_id: o.id }); toast(`${r.status} · ${r.detail || ''}`); setTimeout(route, 800); };
  }
  $$('[data-chview]').forEach((b) => b.onclick = async () => { const c = changes.find((x) => x.id === b.dataset.chview); $('iframe.pv').srcdoc = (await previewHTML(c.config)).html; window.scrollTo(0, 0); });
  $$('[data-chpub]').forEach((b) => b.onclick = async () => { if (!confirm(L.confirmPublish)) return; b.disabled = true; await fn('publish-card', { order_id: o.id, change_id: b.dataset.chpub, slug: $('#slug')?.value }); route(); });
  $$('[data-chrej]').forEach((b) => b.onclick = async () => { check(await sb.from('changes').update({ status: 'rejected' }).eq('id', b.dataset.chrej)); route(); });
}
// same rule as the server (supabase/functions/_shared/util.ts)
function dnsRecords(domain, host) {
  const d = domain.toLowerCase(), labels = d.split('.');
  const apexLen = ['co.uk', 'org.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'com.co', 'net.co', 'com.es', 'com.mx', 'com.ar', 'com.au', 'co.nz'].some((s) => d.endsWith('.' + s)) ? 3 : 2;
  if (labels.length <= apexLen) return ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'].map((ip) => ({ type: 'A', host: '@', value: ip }));
  return [{ type: 'CNAME', host: labels.slice(0, labels.length - apexLen).join('.'), value: host }];
}

// ------------------------------------------------------------ customers (all who requested or bought)
async function customersView() {
  const rows = check(await sb.from('customers').select('*, orders(id, status, amount_total, created_at, changes(id))').order('created_at', { ascending: false }));
  const L = t();
  await shell('customers', `<h1>${esc(L.customers)}</h1><div class="card"><div class="bar"><input id="q" type="search" placeholder="${esc(L.search)}"></div>
   <table><thead><tr><th>${esc(L.client)}</th><th>${esc(L.company)}</th><th>${esc(L.email)}</th><th>${esc(L.orders)}</th><th>${esc(L.changes)}</th><th>${esc(L.date)}</th></tr></thead><tbody>
   ${rows.map((c) => `<tr class="click" data-id="${c.id}" data-s="${esc(JSON.stringify([c.name, c.company, c.email]).toLowerCase())}"><td>${esc(c.name)}</td><td>${esc(c.company || '—')}</td><td>${esc(c.email)}</td><td>${c.orders.length}</td><td>${c.orders.reduce((n, o) => n + o.changes.length, 0)}</td><td>${fmtDate(c.created_at)}</td></tr>`).join('')}</tbody></table></div>`);
  $('#q').oninput = (e) => $$('tr[data-s]').forEach((r) => { r.hidden = !r.dataset.s.includes(e.target.value.toLowerCase()); });
  $$('tr[data-id]').forEach((r) => r.onclick = () => { location.hash = '#/customer/' + r.dataset.id; });
}
async function customerView(id) {
  const c = check(await sb.from('customers').select('*, orders(*, changes(*))').eq('id', id).single());
  const L = t();
  await shell('customers', `<p><a href="#/customers">← ${esc(L.customers)}</a></p><h1>${esc(c.name)}</h1>
  <div class="card"><dl class="kv"><dt>${esc(L.company)}</dt><dd>${esc(c.company || '—')}</dd><dt>${esc(L.email)}</dt><dd>${esc(c.email)}</dd><dt>Tel.</dt><dd>${esc(c.phone || '—')}</dd><dt>${esc(L.date)}</dt><dd>${fmtDate(c.created_at)}</dd></dl>
   <div class="row" style="margin-top:12px"><button class="btn" id="exp">⬇ ${esc(L.export)}</button><button class="btn d" id="del">${esc(L.erase)}</button></div></div>
  <div class="card"><h2>${esc(L.history)}</h2><table>${c.orders.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((o) => `<tr class="click" data-id="${o.id}"><td>${fmtDate(o.created_at)}</td><td>${st(o.status)}</td><td>${m(o.amount_total, o.currency)}</td><td>${esc(o.published_url || '')}</td></tr>
   ${o.changes.map((ch) => `<tr><td style="padding-left:28px">↳ ${fmtDate(ch.created_at)}</td><td>${st(ch.status, 'CH')}</td><td>${ch.is_free ? 'Gratis' : m(ch.amount)}</td><td>${esc(ch.client_notes || '')}</td></tr>`).join('')}`).join('')}</table></div>`);
  $$('tr[data-id]').forEach((r) => r.onclick = () => { location.hash = '#/order/' + r.dataset.id; });
  $('#exp').onclick = async () => {
    const d = await fn('admin-tools', { action: 'export_customer', customer_id: id });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = `klicks-customer-${id}.json`; a.click();
  };
  $('#del').onclick = async () => { if (confirm(L.confirmErase) && prompt('DELETE') === 'DELETE') { await fn('admin-tools', { action: 'delete_customer', customer_id: id }); location.hash = '#/customers'; } };
}

// ------------------------------------------------------------ products (accessories catalogue)
async function productsView() {
  const rows = check(await sb.from('products').select('*').order('sort_order'));
  const L = t(), url = (p) => (p.photo_path ? `${PUBLIC.SUPABASE_URL}/storage/v1/object/public/product-photos/${p.photo_path}` : '');
  await shell('products', `<h1>${esc(L.products)}</h1><div class="card"><table><thead><tr><th>${esc(L.photo)}</th><th>${esc(L.name)} EN / ES</th><th>${esc(L.desc)} EN / ES</th><th>${esc(L.price)}</th><th>${esc(L.active)}</th><th>${esc(L.nfc)}</th><th>${esc(L.order)}</th><th></th></tr></thead><tbody>
   ${rows.map((p, i) => `<tr data-id="${p.id}">
     <td>${url(p) ? `<img class="ph" src="${esc(url(p))}" alt="">` : '<div class="ph"></div>'}<input type="file" accept="image/jpeg,image/png,image/webp" data-photo style="width:110px;font-size:11px"></td>
     <td><input data-k="name_en" value="${esc(p.name_en)}"><input data-k="name_es" value="${esc(p.name_es)}"></td>
     <td><input data-k="desc_en" value="${esc(p.desc_en || '')}"><input data-k="desc_es" value="${esc(p.desc_es || '')}"></td>
     <td><input data-k="price" type="number" step="0.01" min="0" value="${(p.price / 100).toFixed(2)}" style="width:90px"></td>
     <td><input data-k="active" type="checkbox" ${p.active ? 'checked' : ''}></td><td><input data-k="has_nfc" type="checkbox" ${p.has_nfc ? 'checked' : ''}></td>
     <td><button class="btn" data-mv="-1" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn" data-mv="1" ${i === rows.length - 1 ? 'disabled' : ''}>↓</button></td>
     <td><button class="btn p" data-save>${esc(L.save)}</button></td></tr>`).join('')}</tbody></table>
   <p><button class="btn" id="add">+ ${esc(L.addProduct)}</button></p><p class="muted">Inactivo = no se muestra al cliente; los pedidos antiguos conservan su copia de nombre y precio.</p></div>`);
  const rowData = (tr) => Object.fromEntries($$('[data-k]', tr).map((i) => [i.dataset.k, i.type === 'checkbox' ? i.checked : i.dataset.k === 'price' ? Math.round(parseFloat(i.value || '0') * 100) : i.value]));
  $$('tr[data-id]').forEach((tr) => {
    const id = tr.dataset.id;
    $('[data-save]', tr).onclick = async () => { check(await sb.from('products').update(rowData(tr)).eq('id', id)); toast(L.saved); };
    $('[data-photo]', tr).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const path = `${id}-${Date.now()}.${f.type.split('/')[1]}`;
      check(await sb.storage.from('product-photos').upload(path, f, { contentType: f.type }));
      check(await sb.from('products').update({ photo_path: path }).eq('id', id)); route();
    };
    $$('[data-mv]', tr).forEach((b) => b.onclick = async () => {
      const i = rows.findIndex((r) => r.id === id), j = i + +b.dataset.mv;
      check(await sb.from('products').update({ sort_order: j }).eq('id', rows[i].id));
      check(await sb.from('products').update({ sort_order: i }).eq('id', rows[j].id)); route();
    });
  });
  $('#add').onclick = async () => { check(await sb.from('products').insert({ name_en: 'New product', name_es: 'Nuevo producto', price: 100, active: false, sort_order: rows.length })); route(); };
}

// ------------------------------------------------------------ settings
async function settingsView() {
  const L = t();
  const S = Object.fromEntries(check(await sb.from('settings').select('*')).map((r) => [r.key, r]));
  const zones = check(await sb.from('shipping_zones').select('*').order('sort_order'));
  const v = (k) => S[k]?.value;
  const p2 = (x) => (x == null ? '' : (x / 100).toFixed(2));
  const field = (k, label, val, type = 'text', extra = '') => `<label class="f"><span>${esc(label)}</span><input data-set="${k}" data-type="${type}" value="${esc(val ?? '')}" ${type === 'money' ? 'type="number" step="0.01" min="0"' : type === 'number' ? 'type="number" step="any"' : ''} ${extra}><small class="muted">${esc(S[k]?.description || '')}</small></label>`;
  await shell('settings', `<h1>${esc(L.settings)}</h1>
  <div class="grid2"><div class="card"><h2>${esc(L.general)}</h2>
    ${field('card_price', 'PRECIO_TARJETA (£)', p2(v('card_price')), 'money')}
    ${field('change_fee', 'PRECIO_CAMBIO (£)', p2(v('change_fee')), 'money')}
    ${field('currency', 'MONEDA', v('currency'))}
    ${field('free_change_months', 'MESES_CAMBIOS_GRATIS', v('free_change_months'), 'number')}
    ${field('max_free_changes', 'MAX_CAMBIOS_GRATIS', v('max_free_changes'), 'number')}
    ${field('contact_email', 'Email', v('contact_email'))}
    ${field('whatsapp', 'WhatsApp', v('whatsapp'))}
    ${field('terms_version', 'VERSION_TERMINOS', v('terms_version'))}
    ${field('terms_url', 'Terms URL', v('terms_url'))}
    ${field('privacy_url', 'Privacy URL', v('privacy_url'))}
    ${field('cards_base_url', 'Cards base URL', v('cards_base_url'))}
    <label class="f"><span>GitHub (owner, cards_repo, branch, pages_host)</span><textarea data-set="github" data-type="json" rows="3">${esc(JSON.stringify(v('github'), null, 1))}</textarea></label>
    <button class="btn p" data-savegroup>${esc(L.save)}</button></div>

  <div><div class="card"><h2>${esc(L.ship)}</h2>
    ${field('ship_country', 'PAIS_ENVIO', v('ship_country'))}
    ${field('nfc_colors', 'TARJETAS_NFC_COLORES (JSON)', JSON.stringify(v('nfc_colors')), 'json')}
    ${field('nfc_free_qty', 'TARJETAS_NFC_GRATIS', v('nfc_free_qty'), 'number')}
    <button class="btn p" data-savegroup>${esc(L.save)}</button>
    <h2 style="margin-top:16px">${esc(L.zones)}</h2>
    <table>${zones.map((z) => `<tr data-zone="${z.id}"><td><input data-z="country" value="${esc(z.country)}" style="width:110px"></td><td><input data-z="zone" value="${esc(z.zone)}" style="width:110px"></td><td><input data-z="carrier" value="${esc(z.carrier)}" style="width:110px"></td>
      <td><input data-z="rate" type="number" step="0.01" value="${p2(z.rate)}" style="width:70px"></td><td><input data-z="cities" value="${esc((z.cities || []).join(', '))}" placeholder="${esc(L.cities)}" style="width:110px"></td>
      <td><input data-z="active" type="checkbox" ${z.active ? 'checked' : ''}></td><td><button class="btn" data-zsave>${esc(L.save)}</button></td></tr>`).join('')}</table>
    <p><button class="btn" id="addZone">+ ${esc(L.addZone)}</button></p></div>

  <div class="card"><h2>${esc(L.security)}</h2>
    <label class="f" style="flex-direction:row;align-items:center"><input type="checkbox" data-set="require_mfa" data-type="bool" ${v('require_mfa') ? 'checked' : ''}> ${esc(L.mfa)}</label>
    <p><button class="btn" id="enroll">${esc(L.enrollMfa)}</button></p>
    <label class="f"><span>${esc(L.retention)}</span><textarea data-set="retention_days" data-type="json" rows="3">${esc(JSON.stringify(v('retention_days'), null, 1))}</textarea></label>
    <button class="btn p" data-savegroup>${esc(L.save)}</button> <button class="btn" id="purge">${esc(L.purge)}</button></div></div></div>

  <div class="card"><h2>${esc(L.brand)}</h2>
    ${field('brand_colors', 'Brand colours (JSON)', JSON.stringify(v('brand_colors')), 'json')}
    ${field('min_scale', 'ESCALA_MINIMA', v('min_scale'), 'number')}
    <label class="f"><span>Design tokens — overrides (JSON, null = use app/shared/design-tokens.json)</span><textarea data-set="design_tokens" data-type="json" rows="8" style="font-family:monospace">${esc(JSON.stringify(v('design_tokens'), null, 1))}</textarea></label>
    <button class="btn p" data-savegroup>${esc(L.save)}</button></div>`);

  $$('[data-savegroup]').forEach((b) => b.onclick = async () => {
    for (const el of $$('[data-set]', b.closest('.card'))) {
      let val = el.type === 'checkbox' ? el.checked : el.value;
      try {
        if (el.dataset.type === 'money') val = val === '' ? null : Math.round(parseFloat(val) * 100);
        else if (el.dataset.type === 'number') val = Number(val);
        else if (el.dataset.type === 'json') val = JSON.parse(val);
      } catch { toast(`JSON: ${el.dataset.set}`, true); return; }
      check(await sb.from('settings').update({ value: val }).eq('key', el.dataset.set));
    }
    toast(L.saved);
  });
  $$('tr[data-zone]').forEach((tr) => { $('[data-zsave]', tr).onclick = async () => {
    const z = Object.fromEntries($$('[data-z]', tr).map((i) => [i.dataset.z, i.type === 'checkbox' ? i.checked : i.dataset.z === 'rate' ? Math.round(parseFloat(i.value || '0') * 100) : i.dataset.z === 'cities' ? i.value.split(',').map((s) => s.trim()).filter(Boolean) : i.value]));
    check(await sb.from('shipping_zones').update(z).eq('id', tr.dataset.zone)); toast(L.saved);
  }; });
  $('#addZone').onclick = async () => { check(await sb.from('shipping_zones').insert({ country: 'United Kingdom', zone: 'New zone', carrier: '—', rate: 0, active: false, sort_order: zones.length })); route(); };
  $('#enroll').onclick = () => mfaGate(true);
  $('#purge').onclick = async () => { const r = await fn('admin-tools', { action: 'purge' }); toast(JSON.stringify(r)); };
}

// ------------------------------------------------------------ audit log
async function auditView() {
  const rows = check(await sb.from('audit_log').select('*').order('created_at', { ascending: false }).limit(300));
  const L = t();
  await shell('audit', `<h1>${esc(L.audit)}</h1><div class="card"><table><thead><tr><th>${esc(L.when)}</th><th>${esc(L.who)}</th><th>${esc(L.action)}</th><th>${esc(L.what)}</th><th></th></tr></thead><tbody>
  ${rows.map((r) => `<tr><td>${fmtDate(r.created_at)}</td><td>${esc(r.actor_email || 'system')}</td><td><b>${esc(r.action)}</b></td><td>${esc(r.entity)} ${r.entity === 'orders' ? `<a href="#/order/${esc(r.entity_id)}">${esc((r.entity_id || '').slice(0, 8))}</a>` : esc((r.entity_id || '').slice(0, 12))}</td><td><code>${esc(r.details ? JSON.stringify(r.details).slice(0, 160) : '')}</code></td></tr>`).join('')}</tbody></table></div>`);
}

boot().catch((e) => { console.error(e); $('#app').innerHTML = `<div class="login"><p class="err">${esc(e.message)}</p></div>`; });
