// PUBLIC front-end configuration. Only public values here — this file is served to every visitor.
// The anon key is designed to be public: Row Level Security decides what it can read.
// NEVER put the service-role key, Stripe secret key or GitHub token here (they live in Supabase secrets).
export const PUBLIC = {
  SUPABASE_URL: 'https://bqlhsiapkfuotlpscbuy.supabase.co', // project klicks-cards (empty = demo mode)
  SUPABASE_ANON_KEY: 'sb_publishable_bA8TXxj1GQDRKvWTExH2oQ_-zcOKzM_', // publishable (public) key — safe in the browser
  CARDS_BASE_URL: 'https://card-digital.klickscreatives.co.uk',
  APP_PATH: '/app/',
  CONTACT_EMAIL: 'hello@klickscreatives.co.uk',
  WHATSAPP: '+447521934523'
};

export const functionsUrl = (name) => `${PUBLIC.SUPABASE_URL}/functions/v1/${name}`;
export const hasBackend = () => !!(PUBLIC.SUPABASE_URL && PUBLIC.SUPABASE_ANON_KEY);

// Fallback values used only in demo mode. The live values come from the `settings` table (Admin > Settings).
export const DEMO_SETTINGS = {
  card_price: 10000, currency: 'GBP', change_fee: null, free_change_months: 6, max_free_changes: 2,
  nfc_colors: ['white', 'black'], nfc_free_qty: 2, ship_country: 'United Kingdom',
  terms_version: '2026-12-v1', terms_url: '#terms', privacy_url: 'legal/privacy.html',
  whatsapp: '+447521934523', contact_email: 'hello@klickscreatives.co.uk'
};
export const DEMO_PRODUCTS = [
  ['Sticker', 'Sticker'], ['NFC keyring', 'Llavero NFC'], ['Metal keyring', 'Llavero de metal'],
  ['Wall board', 'Tablero de pared'], ['Wristband', 'Manilla'], ['Table board', 'Tablero de mesa']
].map(([en, es], i) => ({ id: 'demo-' + i, name_en: en, name_es: es, desc_en: '', desc_es: '', price: 100, photo_url: '', has_nfc: i !== 0 && i !== 2, sort_order: i }));
export const DEMO_ZONES = [{ id: 'demo-uk', country: 'United Kingdom', zone: 'UK mainland', carrier: 'Royal Mail', rate: 0, label: 'UK — Royal Mail (rate pending)' }];

export async function restGet(path) {
  // New-style publishable keys (sb_publishable_…) go only in the `apikey` header — they are not JWTs.
  const r = await fetch(`${PUBLIC.SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: PUBLIC.SUPABASE_ANON_KEY } });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
export async function callFn(name, body, method = 'POST', query = '') {
  const r = await fetch(functionsUrl(name) + query, {
    method, headers: { 'Content-Type': 'application/json', apikey: PUBLIC.SUPABASE_ANON_KEY },
    body: method === 'GET' ? undefined : JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}
/** Public settings (rows with is_public = true) merged over the demo defaults. */
export async function loadPublicSettings() {
  if (!hasBackend()) return { ...DEMO_SETTINGS };
  const rows = await restGet('settings?select=key,value&is_public=eq.true');
  const s = { ...DEMO_SETTINGS };
  rows.forEach((r) => { s[r.key] = r.value; });
  return s;
}
export function money(pence, currency = 'GBP', lang = 'en') {
  return new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'en-GB', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format((pence || 0) / 100);
}
export function slugify(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'card';
}
