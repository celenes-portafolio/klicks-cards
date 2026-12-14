// PUBLIC. Receives the finished design + order choices, stores a `pending_payment` order (images into the
// private bucket) and returns a Stripe Checkout URL. Every price is recalculated here from the database —
// amounts sent by the browser are ignored. The webhook marks the order as paid.
import { handle, json, db, stripe, env, getSettings, HttpError, isEmail, isDomain, cleanConfig, storeConfigImages } from '../_shared/util.ts';

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const b = await req.json();
  const c = db();
  const S = await getSettings(c);
  const lang = b.lang === 'es' ? 'es' : 'en';

  // ---- validation
  const contact = b.contact || {};
  if (!contact.name || String(contact.name).length > 120) throw new HttpError(400, 'Name required');
  if (!isEmail(contact.email)) throw new HttpError(400, 'Valid email required');
  if (!b.terms?.accepted) throw new HttpError(400, 'Terms must be accepted');
  if (b.terms.version !== S.terms_version) throw new HttpError(409, 'Terms have changed — please reload the page');
  const domainType = b.domain?.type === 'custom' ? 'custom' : 'klicks';
  const customDomain = domainType === 'custom' ? String(b.domain.value || '').trim().toLowerCase() : null;
  if (domainType === 'custom' && !isDomain(customDomain)) throw new HttpError(400, 'Invalid domain');
  const nfcColor = (S.nfc_colors || ['white', 'black']).includes(b.nfc?.color) ? b.nfc.color : null;
  const config = cleanConfig(b.config);

  // ---- accessories (snapshot of name + price at purchase time)
  const wanted = (Array.isArray(b.items) ? b.items : []).filter((i: any) => i && i.product_id && Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= 99);
  let items: any[] = [];
  if (wanted.length) {
    const { data, error } = await c.from('products').select('*').in('id', wanted.map((i: any) => i.product_id)).eq('active', true);
    if (error) throw error;
    items = wanted.map((w: any) => {
      const p = data!.find((x: any) => x.id === w.product_id);
      if (!p) throw new HttpError(409, 'A product is no longer available — please reload');
      return { product_id: p.id, name_en: p.name_en, name_es: p.name_es, unit_price: p.price, quantity: w.quantity, has_nfc: p.has_nfc };
    });
  }

  // ---- shipping (always paid by the client, only if something physical is sent)
  const needsShipping = !!nfcColor || items.length > 0;
  let zone: any = null, address: any = null;
  if (needsShipping) {
    const { data } = await c.from('shipping_zones').select('*').eq('id', b.shipping?.zone_id).eq('active', true).maybeSingle();
    if (!data) throw new HttpError(400, 'Choose a delivery option');
    zone = data;
    const a = b.shipping?.address || {};
    if (!a.line1 || !a.city || !a.postcode) throw new HttpError(400, 'Shipping address required');
    address = { line1: String(a.line1).slice(0, 120), line2: String(a.line2 || '').slice(0, 120), city: String(a.city).slice(0, 80), postcode: String(a.postcode).slice(0, 16), country: zone.country, name: String(contact.name).slice(0, 120) };
  }

  const cardPrice = Number(S.card_price);
  const extras = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  const shipping = zone ? zone.rate : 0;
  const total = cardPrice + extras + shipping;
  const currency = String(S.currency || 'GBP').toLowerCase();

  // ---- customer (one row per email)
  const email = contact.email.toLowerCase();
  const { data: existing } = await c.from('customers').select('id').eq('email', email).maybeSingle();
  let customerId = existing?.id;
  const cust = { name: String(contact.name).slice(0, 120), company: contact.company ? String(contact.company).slice(0, 120) : null, phone: contact.phone ? String(contact.phone).slice(0, 40) : null };
  if (customerId) await c.from('customers').update(cust).eq('id', customerId);
  else {
    const { data, error } = await c.from('customers').insert({ ...cust, email }).select('id').single();
    if (error) throw error; customerId = data.id;
  }

  // ---- order + images
  const orderId = crypto.randomUUID();
  await storeConfigImages(c, config, orderId);
  const { error: oe } = await c.from('orders').insert({
    id: orderId, customer_id: customerId, config, status: 'pending_payment', lang, currency: currency.toUpperCase(),
    card_price: cardPrice, extras_total: extras, shipping_cost: shipping, amount_total: total,
    domain_type: domainType, custom_domain: customDomain, contact_email: email,
    client_notes: b.notes ? String(b.notes).slice(0, 1000) : null,
    terms_version: S.terms_version, terms_accepted_at: new Date().toISOString(), terms_lang: b.terms.lang === 'es' ? 'es' : 'en',
    nfc_color: nfcColor, nfc_free_qty: nfcColor ? Number(S.nfc_free_qty || 2) : 0,
    shipping_zone_id: zone?.id ?? null, shipping_address: address, shipping_status: needsShipping ? 'pending' : 'not_required',
  });
  if (oe) throw oe;
  if (items.length) { const { error } = await c.from('order_items').insert(items.map((i) => ({ ...i, order_id: orderId }))); if (error) throw error; }

  // ---- Stripe Checkout (card data never touches our system)
  const name = (i: any) => (lang === 'es' ? i.name_es : i.name_en);
  const line = (n: string, amount: number, quantity = 1) => ({ quantity, price_data: { currency, unit_amount: amount, product_data: { name: n } } });
  const line_items = [line(lang === 'es' ? 'Tarjeta digital Klicks' : 'Klicks digital card', cardPrice)];
  items.forEach((i) => line_items.push(line(name(i), i.unit_price, i.quantity)));
  if (shipping > 0) line_items.push(line((lang === 'es' ? 'Envío' : 'Shipping') + ` — ${zone.zone}`, shipping));

  const app = env('APP_URL').replace(/\/?$/, '/');
  const session = await stripe().checkout.sessions.create({
    mode: 'payment', line_items, customer_email: email, locale: lang,
    client_reference_id: orderId, metadata: { kind: 'order', order_id: orderId },
    payment_intent_data: { metadata: { kind: 'order', order_id: orderId } },
    success_url: `${app}?paid=1`, cancel_url: `${app}?cancelled=1`,
  });
  await c.from('orders').update({ stripe_session_id: session.id }).eq('id', orderId);
  return json({ url: session.url });
}));
