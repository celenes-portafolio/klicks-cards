// Stripe → us. Signature-verified. Marks orders / change requests as paid and sends the emails.
// Stripe Dashboard > Developers > Webhooks: endpoint …/functions/v1/stripe-webhook,
// events: checkout.session.completed, checkout.session.async_payment_succeeded.  Secret: STRIPE_WEBHOOK_SECRET.
import Stripe from 'npm:stripe@17';
import { db, stripe, env, getSettings, audit, money } from '../_shared/util.ts';
import { sendEmail, layout, tr, esc } from '../_shared/email.ts';

const crypto = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  const sig = req.headers.get('stripe-signature');
  const body = await req.text();
  let event: Stripe.Event;
  try { event = await stripe().webhooks.constructEventAsync(body, sig!, env('STRIPE_WEBHOOK_SECRET'), undefined, crypto); }
  catch (e) { console.error('Bad signature', e); return new Response('Bad signature', { status: 400 }); }

  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') return new Response('ignored');
  const s = event.data.object as Stripe.Checkout.Session;
  if (s.payment_status !== 'paid') return new Response('not paid yet');
  const c = db();
  const S = await getSettings(c);
  const klicks = S.contact_email || 'hello@klickscreatives.co.uk';
  const admin = env('ADMIN_URL', false) || env('APP_URL').replace(/\/?$/, '/') + 'admin/';
  const pi = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id;

  if (s.metadata?.kind === 'order') {
    // idempotent: only the first delivery flips pending_payment -> new_paid
    const { data: o } = await c.from('orders').update({ status: 'new_paid', paid_at: new Date().toISOString(), stripe_payment_intent: pi })
      .eq('id', s.metadata.order_id).eq('status', 'pending_payment').select('*, customers(name, company)').maybeSingle();
    if (!o) return new Response('already processed');
    await audit(c, 'paid', 'orders', o.id, { amount: o.amount_total, session: s.id });
    const t = tr(o.lang), total = money(o.amount_total, o.currency, o.lang);
    await sendEmail(o.contact_email, t.paidSubject, layout(t.paid(o.customers?.name || '', total)));
    await sendEmail(klicks, `Nuevo pedido pagado — ${o.customers?.company || o.customers?.name} (${total})`, layout(
      `<p><b>Nuevo pedido pagado</b></p><p>Cliente: ${esc(o.customers?.name)}<br>Empresa: ${esc(o.customers?.company || '—')}<br>Importe: ${esc(total)}<br>Dominio: ${o.domain_type === 'custom' ? esc(o.custom_domain) : 'subdominio Klicks'}<br>Envío: ${o.shipping_status === 'pending' ? 'sí' : 'no'}</p><p><a href="${esc(admin)}#/order/${o.id}">Abrir en el panel</a></p>`));
  }

  if (s.metadata?.kind === 'change') {
    const { data: ch } = await c.from('changes').update({ status: 'pending_review' })
      .eq('id', s.metadata.change_id).eq('status', 'pending_payment').select('*, orders(id, lang, contact_email, slug, customers(name))').maybeSingle();
    if (!ch) return new Response('already processed');
    await audit(c, 'paid', 'changes', ch.id, { amount: ch.amount, session: s.id });
    const t = tr(ch.orders.lang);
    await sendEmail(ch.orders.contact_email, t.changeSubject, layout(t.change(ch.orders.customers?.name || '')));
    await sendEmail(klicks, `Solicitud de cambio (pagada) — ${ch.orders.customers?.name}`, layout(
      `<p>Nueva solicitud de cambio pagada para <b>${esc(ch.orders.slug || ch.orders.id)}</b>.</p><p>${esc(ch.client_notes || '')}</p><p><a href="${esc(admin)}#/order/${ch.orders.id}">Revisar en el panel</a></p>`));
  }
  return new Response('ok');
});
