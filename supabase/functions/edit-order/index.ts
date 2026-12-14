// PUBLIC, protected by the private edit token (no password). The client only ever reaches THEIR order.
//   GET  ?token=…                      → current config (+ signed image URLs) and free-change status
//   POST {token, config, notes}        → change request: free (→ review) or paid (→ Stripe Checkout first)
//   POST {token, action:'data_request', kind:'access'|'erasure'} → UK GDPR request, notified to Klicks
// Every change is reviewed by Klicks before it is published (publish-card).
import { handle, json, db, stripe, env, getSettings, HttpError, sha256Hex, cleanConfig, storeConfigImages, audit, money } from '../_shared/util.ts';
import { sendEmail, layout, tr, esc } from '../_shared/email.ts';

async function orderByToken(c: ReturnType<typeof db>, token: unknown) {
  if (typeof token !== 'string' || token.length < 40 || token.length > 64) throw new HttpError(404, 'Invalid link');
  const { data } = await c.from('orders').select('*, customers(name)').eq('edit_token_hash', await sha256Hex(token)).eq('edit_token_revoked', false).neq('status', 'cancelled').maybeSingle();
  if (!data) throw new HttpError(404, 'Invalid link');
  return data;
}
async function freeStatus(c: ReturnType<typeof db>, o: any, S: any) {
  const until = new Date(o.first_published_at || o.published_at || Date.now());
  until.setMonth(until.getMonth() + Number(S.free_change_months || 6));
  const { count } = await c.from('changes').select('id', { count: 'exact', head: true }).eq('order_id', o.id).eq('is_free', true).neq('status', 'rejected');
  const left = Date.now() <= until.getTime() ? Math.max(0, Number(S.max_free_changes || 2) - (count || 0)) : 0;
  return { left, until: until.toISOString() };
}

Deno.serve(handle(async (req) => {
  const c = db(), S = await getSettings(c);
  const admin = env('ADMIN_URL', false) || env('APP_URL').replace(/\/?$/, '/') + 'admin/';
  const klicks = S.contact_email || 'hello@klickscreatives.co.uk';

  if (req.method === 'GET') {
    const o = await orderByToken(c, new URL(req.url).searchParams.get('token'));
    const images: Record<string, string> = {};
    for (const k of ['banner', 'avatar']) {
      const r = o.config?.[k]?.image;
      if (typeof r === 'string' && r.startsWith('storage:')) {
        const { data } = await c.storage.from('order-assets').createSignedUrl(r.slice(8), 3600);
        if (data) images[r] = data.signedUrl;
      }
    }
    return json({ config: o.config, images, lang: o.lang, url: o.published_url, free: await freeStatus(c, o, S), fee: S.change_fee, currency: o.currency });
  }

  const b = await req.json();
  const o = await orderByToken(c, b.token);
  const t = tr(o.lang);

  if (b.action === 'data_request') {
    const kind = b.kind === 'erasure' ? 'borrado' : 'acceso / copia';
    await audit(c, 'data_request', 'customers', o.customer_id, { kind: b.kind, order_id: o.id });
    await sendEmail(klicks, `Solicitud de datos (${kind}) — ${o.customers?.name}`, layout(
      `<p>El cliente <b>${esc(o.customers?.name)}</b> solicita <b>${kind}</b> de sus datos personales (UK GDPR: responder en un mes).</p><p><a href="${esc(admin)}#/customer/${o.customer_id}">Abrir ficha del cliente</a> → Exportar / Borrar.</p>`));
    return json({ ok: true });
  }

  const config = cleanConfig(b.config);
  const changeId = crypto.randomUUID();
  await storeConfigImages(c, config, `${o.id}/changes`);
  const free = await freeStatus(c, o, S);
  const notes = b.notes ? String(b.notes).slice(0, 1000) : null;

  if (free.left > 0) {
    const { error } = await c.from('changes').insert({ id: changeId, order_id: o.id, config, is_free: true, amount: 0, status: 'pending_review', client_notes: notes });
    if (error) throw error;
    await sendEmail(o.contact_email, t.changeSubject, layout(t.change(o.customers?.name || '')));
    await sendEmail(klicks, `Solicitud de cambio (gratuita) — ${o.customers?.name}`, layout(
      `<p>Nueva solicitud de cambio gratuita para <b>${esc(o.slug)}</b>. Quedan ${free.left - 1} gratuitas.</p><p>${esc(notes || '')}</p><p><a href="${esc(admin)}#/order/${o.id}">Revisar en el panel</a></p>`));
    return json({ status: 'pending_review' });
  }

  const fee = S.change_fee == null ? null : Number(S.change_fee);
  if (!fee) throw new HttpError(409, `Please contact ${klicks} to request this change.`);
  const { error } = await c.from('changes').insert({ id: changeId, order_id: o.id, config, is_free: false, amount: fee, status: 'pending_payment', client_notes: notes });
  if (error) throw error;
  const app = env('APP_URL').replace(/\/?$/, '/');
  const session = await stripe().checkout.sessions.create({
    mode: 'payment', customer_email: o.contact_email, locale: o.lang,
    line_items: [{ quantity: 1, price_data: { currency: String(S.currency || 'GBP').toLowerCase(), unit_amount: fee, product_data: { name: o.lang === 'es' ? 'Cambio de tarjeta digital' : 'Digital card change' } } }],
    metadata: { kind: 'change', change_id: changeId, order_id: o.id }, client_reference_id: changeId,
    success_url: `${app}?token=${encodeURIComponent(b.token)}&changed=1`, cancel_url: `${app}?token=${encodeURIComponent(b.token)}`,
  });
  await c.from('changes').update({ stripe_session_id: session.id }).eq('id', changeId);
  return json({ url: session.url, fee: money(fee, o.currency, o.lang) });
}));
