// Shared server helpers. Secrets come ONLY from Supabase secrets (Deno.env), never from the repo.
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17';

export const env = (k: string, required = true) => {
  const v = Deno.env.get(k);
  if (!v && required) throw new Error(`Missing secret ${k}`);
  return v ?? '';
};

const APP_ORIGIN = () => new URL(env('APP_URL')).origin;
export const cors = (req?: Request) => ({
  'Access-Control-Allow-Origin': (() => { try { return APP_ORIGIN(); } catch { return '*'; } })(),
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  Vary: 'Origin',
});
export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors(), 'Content-Type': 'application/json' } });
export const fail = (msg: string, status = 400) => json({ error: msg }, status);
export const preflight = (req: Request) => (req.method === 'OPTIONS' ? new Response('ok', { headers: cors(req) }) : null);

/** Service-role client: bypasses RLS — server only. */
export const db = (): SupabaseClient =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

export const stripe = () => new Stripe(env('STRIPE_SECRET_KEY'), { httpClient: Stripe.createFetchHttpClient() });

export type Settings = Record<string, any>;
export async function getSettings(c: SupabaseClient): Promise<Settings> {
  const { data, error } = await c.from('settings').select('key,value');
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
}

/** Throws unless the caller is a signed-in admin (respects the require_mfa setting via is_admin()). */
export async function requireAdmin(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const user = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false },
  });
  const { data: u } = await user.auth.getUser(jwt);
  const { data: ok } = await user.rpc('is_admin');
  if (!u?.user || ok !== true) throw new HttpError(403, 'Admins only');
  return u.user;
}
export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function audit(c: SupabaseClient, action: string, entity: string, entity_id: string | null, details: unknown = null, actor?: { id: string; email?: string }) {
  await c.from('audit_log').insert({ action, entity, entity_id, details, actor_id: actor?.id ?? null, actor_email: actor?.email ?? 'system' });
}

export async function sha256Hex(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** 256-bit random, URL-safe edit token. */
export function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const isEmail = (v: unknown) => typeof v === 'string' && v.length < 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
export const isDomain = (v: unknown) => typeof v === 'string' && v.length < 200 && /^(?!-)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(v);

export function slugify(s: string) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'card';
}
export const RESERVED_SLUGS = new Set(['app', 'admin', 'api', 'assets', 'supabase', 'scripts', 'test', 'personal', 'index', 'shared', 'legal', 'img', 'cname']);

/** DNS records the client must add for a custom domain served by GitHub Pages. */
const TWO_LEVEL = ['co.uk', 'org.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'com.co', 'net.co', 'com.es', 'com.mx', 'com.ar', 'com.au', 'co.nz'];
export function dnsRecords(domain: string, pagesHost: string) {
  const d = domain.toLowerCase(), labels = d.split('.');
  const apexLen = TWO_LEVEL.some((s) => d.endsWith('.' + s)) ? 3 : 2;
  if (labels.length <= apexLen) {
    return ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'].map((ip) => ({ type: 'A', host: '@', value: ip }));
  }
  return [{ type: 'CNAME', host: labels.slice(0, labels.length - apexLen).join('.'), value: pagesHost }];
}

export function money(pence: number, currency = 'GBP', lang = 'en') {
  return new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'en-GB', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format((pence || 0) / 100);
}

/** Moves data-URL images of a config into the private bucket and replaces them by `storage:<path>`. */
export async function storeConfigImages(c: SupabaseClient, config: any, folder: string) {
  for (const k of ['banner', 'avatar']) {
    const v = config?.[k]?.image;
    if (typeof v !== 'string' || !v) continue;
    if (v.startsWith('storage:')) { if (!v.slice(8).startsWith(folder.split('/')[0] + '/')) config[k].image = null; continue; } // never accept other orders' files
    const m = v.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) { config[k].image = null; continue; }
    const bytes = Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0));
    if (bytes.length > 8 * 1024 * 1024) throw new HttpError(413, 'Image too large');
    const path = `${folder}/${k}-${Date.now()}.${m[1].split('/')[1]}`;
    const { error } = await c.storage.from('order-assets').upload(path, bytes, { contentType: m[1], upsert: true });
    if (error) throw error;
    config[k].image = 'storage:' + path;
  }
  return config;
}

/** Light structural validation of a card config coming from the browser. */
export function cleanConfig(cfg: any) {
  if (!cfg || typeof cfg !== 'object' || !cfg.business || !cfg.buttons || !cfg.theme) throw new HttpError(400, 'Invalid card configuration');
  const size = JSON.stringify({ ...cfg, banner: { ...cfg.banner, image: null }, avatar: { ...cfg.avatar, image: null } }).length;
  if (size > 50_000) throw new HttpError(413, 'Configuration too large');
  cfg.buttons.items = (cfg.buttons.items || []).slice(0, 8);
  cfg.social.items = (cfg.social?.items || []).slice(0, 6);
  return cfg;
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    const pf = preflight(req); if (pf) return pf;
    try { return await fn(req); }
    catch (e) {
      console.error(e);
      return fail(e instanceof HttpError ? e.message : 'Server error', e instanceof HttpError ? e.status : 500);
    }
  };
}
