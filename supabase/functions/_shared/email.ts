// Transactional email through Resend (https://resend.com). Secrets: RESEND_API_KEY, EMAIL_FROM.
// Client emails use the order language; internal notices to Klicks are in Spanish.
import { env } from './util.ts';

type Attachment = { filename: string; content: string /* base64 */ };
export async function sendEmail(to: string, subject: string, html: string, attachments: Attachment[] = []) {
  const key = env('RESEND_API_KEY', false);
  if (!key) { console.warn('RESEND_API_KEY not set — email skipped:', subject); return; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('EMAIL_FROM'), to: [to], subject, html, attachments }),
  });
  if (!r.ok) console.error('Resend error', r.status, await r.text());
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const layout = (body: string) => `<!doctype html><html><body style="margin:0;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif;color:#252525">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#000;padding:18px 24px;color:#fff;font-weight:bold;font-size:18px"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#ff4000;margin-right:8px"></span>Klicks Creatives</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.5">${body}</td></tr>
<tr><td style="padding:16px 24px;background:#f9f9f9;font-size:12px;color:#555">Klicks Creatives UK · <a href="mailto:hello@klickscreatives.co.uk" style="color:#252525">hello@klickscreatives.co.uk</a></td></tr>
</table></td></tr></table></body></html>`;
export const button = (href: string, label: string) =>
  `<p><a href="${esc(href)}" style="display:inline-block;background:#ff4000;color:#000;font-weight:bold;text-decoration:none;padding:12px 22px;border-radius:22px">${esc(label)}</a></p>`;

type Rec = { type: string; host: string; value: string };
const recTable = (recs: Rec[]) => `<table cellpadding="6" style="border-collapse:collapse;font-family:monospace;font-size:13px">${recs.map((r) => `<tr><td style="border:1px solid #ddd">${esc(r.type)}</td><td style="border:1px solid #ddd">${esc(r.host)}</td><td style="border:1px solid #ddd">${esc(r.value)}</td></tr>`).join('')}</table>`;

const T = {
  en: {
    paidSubject: 'We have received your Klicks digital card order',
    paid: (name: string, total: string) => `<p>Hi ${esc(name)},</p><p>Thank you! We have received your order and payment (<b>${esc(total)}</b>). Our designer will review your card and let you know as soon as it is online.</p>`,
    pubSubject: 'Your Klicks digital card is live',
    pub: (name: string) => `<p>Hi ${esc(name)},</p><p>Your digital card is online. Your QR code is attached.</p>`,
    open: 'Open my card', edit: 'Edit my card',
    editNote: 'This private edit link is personal — do not share it. Changes are reviewed by Klicks before publishing.',
    dns: (d: string, recs: Rec[]) => `<p><b>Your domain ${esc(d)}</b>: add ${recs.length > 1 ? 'these DNS records' : 'this DNS record'} at your domain provider:</p>${recTable(recs)}<p>We will confirm once it is active (it can take up to 24 hours).</p>`,
    shipSubject: 'Your Klicks package is on its way',
    ship: (name: string, n: string) => `<p>Hi ${esc(name)},</p><p>Your package has been sent. Tracking number: <b>${esc(n)}</b>.</p>`,
    changeSubject: 'We have received your change request',
    change: (name: string) => `<p>Hi ${esc(name)},</p><p>We have received your change request. Klicks will review it before publishing.</p>`,
  },
  es: {
    paidSubject: 'Hemos recibido tu pedido de tarjeta digital Klicks',
    paid: (name: string, total: string) => `<p>Hola ${esc(name)}:</p><p>¡Gracias! Hemos recibido tu pedido y tu pago (<b>${esc(total)}</b>). Nuestra diseñadora revisará tu tarjeta y te avisaremos en cuanto esté en línea.</p>`,
    pubSubject: 'Tu tarjeta digital Klicks ya está en línea',
    pub: (name: string) => `<p>Hola ${esc(name)}:</p><p>Tu tarjeta digital ya está en línea. Te adjuntamos tu código QR.</p>`,
    open: 'Abrir mi tarjeta', edit: 'Editar mi tarjeta',
    editNote: 'Este enlace privado de edición es personal: no lo compartas. Klicks revisa cada cambio antes de publicarlo.',
    dns: (d: string, recs: Rec[]) => `<p><b>Tu dominio ${esc(d)}</b>: añade ${recs.length > 1 ? 'estos registros DNS' : 'este registro DNS'} en tu proveedor de dominio:</p>${recTable(recs)}<p>Te confirmaremos cuando esté activo (puede tardar hasta 24 horas).</p>`,
    shipSubject: 'Tu paquete de Klicks está en camino',
    ship: (name: string, n: string) => `<p>Hola ${esc(name)}:</p><p>Hemos enviado tu paquete. Número de seguimiento: <b>${esc(n)}</b>.</p>`,
    changeSubject: 'Hemos recibido tu solicitud de cambio',
    change: (name: string) => `<p>Hola ${esc(name)}:</p><p>Hemos recibido tu solicitud de cambio. Klicks la revisará antes de publicarla.</p>`,
  },
};
export const tr = (lang: string) => (lang === 'es' ? T.es : T.en);
export { esc };
