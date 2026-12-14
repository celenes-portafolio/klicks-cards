// Renders sample cards (one per button layout) into test/samples/ — checks the renderer runs outside the browser
// exactly as the publish Edge Function uses it. Open http://localhost:8080/test/samples/ after `npm run serve`.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { renderCard, renderVCard, defaultConfig } from '../app/shared/card-renderer.js';

const T = JSON.parse(await readFile(new URL('../app/shared/design-tokens.json', import.meta.url)));
const out = new URL('../test/samples/', import.meta.url);
await mkdir(out, { recursive: true });

const base = defaultConfig();
base.business = { sector: 'creative', line1: 'Alex Morgan', line2: 'Creative Director', company: 'Klicks Creatives UK', description: 'Brand design, websites and digital cards for businesses that want to stand out.', phone: '+44 7521 934523', email: 'hello@klickscreatives.co.uk', website: 'klickscreatives.co.uk', address: 'London, UK' };
base.avatar.image = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#252525"/><circle cx="50" cy="50" r="28" fill="#ff4000"/></svg>');
base.theme.line2 = '#c23100';
const labels = [['phone', 'Call me'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['website', 'Website'], ['location', 'Find us'], ['booking', 'Book a call'], ['vcard', 'Save contact'], ['link', 'Portfolio']];
base.social = { header: 'Follow Us', shape: 'circle', items: ['instagram', 'facebook', 'linkedin', 'tiktok', 'x', 'youtube'].map((n) => ({ network: n, url: 'https://example.com/' + n })) };

const links = [];
for (const id of Object.keys(T.buttonLayouts).filter((k) => !k.startsWith('_'))) {
  const c = structuredClone(base);
  c.buttons.layout = id;
  c.buttons.style = id === '09' ? 'editorial' : ['capsule', 'solid', 'outline', 'rectangular'][+id % 4];
  c.buttons.items = labels.slice(0, T.buttonLayouts[id].slots.split(' ').length).map(([type, label], i) => ({ type, label, value: type === 'link' || type === 'booking' ? 'example.com' : '', highlight: i === 0 }));
  await mkdir(new URL(`layout-${id}/`, out), { recursive: true });
  await writeFile(new URL(`layout-${id}/index.html`, out), renderCard(c, T, { vcardHref: 'contact.vcf' }));
  await writeFile(new URL(`layout-${id}/contact.vcf`, out), renderVCard(c));
  links.push(`<li><a href="layout-${id}/">Layout ${id} — ${T.buttonLayouts[id].en} (${c.buttons.style})</a></li>`);
}
await writeFile(new URL('index.html', out), `<!doctype html><meta charset="utf-8"><title>Samples</title><ul>${links.join('')}</ul>`);
console.log('Rendered', links.length, 'samples into test/samples/');
