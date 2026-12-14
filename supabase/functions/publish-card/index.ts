// ADMIN ONLY. Generates the card HTML from its configuration and puts it online through GitHub Pages:
//   Klicks subdomain → <cards repo>/<slug>/index.html (+ img/, contact.vcf, qr.svg)
//   custom domain    → its own repo card-<slug> (root) + CNAME   (GitHub Pages = one domain per repo)
// Body: { order_id, change_id?, slug? }.  Publishing a change applies its config to the order first.
// A fresh private edit token is generated on every publish and emailed with the link + QR (old link stops working).
import QRCode from 'npm:qrcode@1.5.4';
import { handle, json, db, env, getSettings, requireAdmin, HttpError, audit, sha256Hex, newToken, slugify, RESERVED_SLUGS, dnsRecords } from '../_shared/util.ts';
import { commitFiles, ensureDomainRepo, enablePages, listFolder } from '../_shared/github.ts';
import { sendEmail, layout, tr, button } from '../_shared/email.ts';
import { renderCard, renderVCard } from '../_shared/card-renderer.js';
import baseTokens from '../_shared/design-tokens.json' with { type: 'json' };

function deepMerge(a: any, b: any): any {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b ?? a;
  const o = { ...a }; for (const k of Object.keys(b)) o[k] = deepMerge(a?.[k], b[k]); return o;
}

Deno.serve(handle(async (req) => {
  const user = await requireAdmin(req);
  const { order_id, change_id, slug: wantedSlug } = await req.json();
  const c = db(), S = await getSettings(c);
  const T = deepMerge(baseTokens, S.design_tokens || {});
  if (S.min_scale) T.card.minScale = Number(S.min_scale);
  const G = S.github || {};
  if (!G.owner || !G.cards_repo) throw new HttpError(500, 'Settings › github.owner / cards_repo not configured');
  const branch = G.branch || 'main';

  const { data: o } = await c.from('orders').select('*, customers(name)').eq('id', order_id).single();
  if (!o) throw new HttpError(404, 'Order not found');
  if (!o.paid_at || o.status === 'cancelled') throw new HttpError(409, 'Only paid, active orders can be published');
  let config = o.config;
  if (change_id) {
    const { data: ch } = await c.from('changes').select('*').eq('id', change_id).eq('order_id', order_id).single();
    if (!ch || !['pending_review', 'approved'].includes(ch.status)) throw new HttpError(409, 'Change is not ready to publish');
    config = ch.config;
  }

  // ---- slug: from the client name, editable in the panel, unique (adds -2, -3…)
  let base = slugify(wantedSlug || o.slug || config.business?.line1 || config.business?.company);
  if (RESERVED_SLUGS.has(base)) base += '-card';
  let slug = base;
  for (let n = 2; ; n++) {
    const { data: clash } = await c.from('orders').select('id').eq('slug', slug).neq('id', o.id).maybeSingle();
    if (!clash) break;
    slug = `${base}-${n}`;
  }

  // ---- images become public only now (copied from the private bucket into the published folder)
  const pub = structuredClone(config), files: { path: string; content: Uint8Array | string }[] = [];
  for (const k of ['banner', 'avatar']) {
    const ref = pub[k]?.image;
    if (typeof ref === 'string' && ref.startsWith('storage:')) {
      const { data: blob, error } = await c.storage.from('order-assets').download(ref.slice(8));
      if (error) throw error;
      const name = `img/${k}.${ref.split('.').pop()}`;
      files.push({ path: name, content: new Uint8Array(await blob.arrayBuffer()) });
      pub[k].image = name;
    } else if (typeof ref === 'string' && ref.startsWith('data:')) throw new HttpError(400, 'Save the design in the builder before publishing');
  }

  const custom = o.domain_type === 'custom' && o.custom_domain;
  const cardsBase = String(S.cards_base_url).replace(/\/$/, '');
  const url = custom ? `https://${o.custom_domain}/` : `${cardsBase}/${slug}/`;
  files.push({ path: 'index.html', content: renderCard(pub, T, { vcardHref: 'contact.vcf', canonicalUrl: url, lang: o.lang }) });
  files.push({ path: 'contact.vcf', content: renderVCard(pub) });
  files.push({ path: 'qr.svg', content: await QRCode.toString(url, { type: 'svg', margin: 2, color: { dark: '#000000', light: '#ffffff' } }) });

  let repo = G.cards_repo, prefix = `${slug}/`, domainRepo = o.domain_repo;
  if (custom) {
    repo = domainRepo || `card-${slug}`;
    await ensureDomainRepo(G.owner, repo, o.custom_domain);
    prefix = '';
    files.push({ path: 'CNAME', content: o.custom_domain + '\n' });
    domainRepo = repo;
  }
  // slug renamed in the panel → remove the old folder in the same commit
  const remove = !custom && o.slug && o.slug !== slug ? await listFolder(G.owner, repo, branch, o.slug) : [];
  await commitFiles(G.owner, repo, branch, files.map((f) => ({ ...f, path: prefix + f.path })), `Publish ${slug}${change_id ? ' (change)' : ''}`, remove);
  if (custom) await enablePages(G.owner, repo, branch, o.custom_domain);

  // ---- new private edit token (only its hash is stored)
  const token = newToken();
  const now = new Date().toISOString();
  const { error: ue } = await c.from('orders').update({
    config, slug, status: 'published', published_url: url, published_at: now, first_published_at: o.first_published_at || now,
    edit_token_hash: await sha256Hex(token), edit_token_revoked: false,
    domain_repo: domainRepo, domain_status: custom ? (o.domain_status === 'https_ready' ? 'https_ready' : 'pending_dns') : null,
  }).eq('id', o.id);
  if (ue) throw ue;
  if (change_id) await c.from('changes').update({ status: 'published' }).eq('id', change_id);
  await audit(c, change_id ? 'publish_change' : 'publish', 'orders', o.id, { slug, url, repo, change_id }, { id: user.id, email: user.email });

  // ---- email: link + QR + private edit link (+ DNS record for custom domains)
  const t = tr(o.lang), editUrl = `${env('APP_URL').replace(/\/?$/, '/')}?token=${token}`;
  const qrPng: Uint8Array = await QRCode.toBuffer(url, { width: 600, margin: 2 });
  const pagesHost = G.pages_host || `${G.owner.toLowerCase()}.github.io`;
  await sendEmail(o.contact_email, t.pubSubject, layout(
    t.pub(o.customers?.name || '') + button(url, t.open) + `<p style="font-size:13px;color:#555">${url}</p>`
    + (custom && o.domain_status !== 'https_ready' ? t.dns(o.custom_domain, dnsRecords(o.custom_domain, pagesHost)) : '')
    + button(editUrl, t.edit) + `<p style="font-size:12px;color:#555">${t.editNote}</p>`),
    [{ filename: `qr-${slug}.png`, content: btoa(String.fromCharCode(...qrPng)) }]);

  return json({ url, slug, repo });
}));
