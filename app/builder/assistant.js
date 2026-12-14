// Rule-based design assistant (no AI, no per-use cost).
// It only SUGGESTS: every suggestion carries up to 3 alternatives, each a patch {path: value}
// that the builder applies when the client presses ✓. Nothing changes on its own.
import { checkPair, fixContrast, bestTextOn, contrast, rgbToHex, isLight } from '../shared/colors.js';
import { maxButtons } from '../shared/card-renderer.js';

// ---------- real text width measurement (a W is wider than an I) ----------
let _ctx;
function ctx() { return _ctx || (_ctx = document.createElement('canvas').getContext('2d')); }
export function textWidth(text, font, size, weight = 400) {
  const c = ctx(); c.font = `${weight} ${size}px "${font}", sans-serif`;
  return c.measureText(String(text || '')).width;
}
export function countLines(text, font, size, weight, width) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  let lines = 1, cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (textWidth(t, font, size, weight) > width && cur) { lines++; cur = w; } else cur = t;
  }
  return lines;
}
/** Longest prefix (on word boundaries) that fits in `maxLines` lines. */
export function fitText(text, font, size, weight, width, maxLines = 1) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  let out = '';
  for (const w of words) {
    const t = out ? out + ' ' + w : w;
    if (countLines(t, font, size, weight, width) > maxLines) break;
    out = t;
  }
  return out || String(text || '').slice(0, 8);
}
/** Cut at the last whole word within `max` characters. */
export function wordCut(s, max) {
  s = String(s || '').trim();
  if (s.length <= max) return s;
  const sl = s.slice(0, max + 1);
  const i = Math.max(...[' ', '-', ',', '·', '.', ';'].map((c) => sl.lastIndexOf(c)));
  return (i > 0 ? sl.slice(0, i) : s.slice(0, max)).replace(/[\s,.;:·–-]+$/, '');
}

/** Usable widths (px) derived from the tokens, at the desktop reference width. */
export function geometry(T) {
  const content = T.card.width * T.card.contentWidthPct / 100;
  const zone = content * T.card.buttonsWidthPct / 100;
  const B = T.buttons, pad = B.paddingX * 2, icon = B.iconSize + 8;
  const col = (zone - B.gap) / 2;
  return { content, zone, full: zone - pad - icon, half: col - pad - icon, square: col - 16, editorial: zone - 4 - icon - 22 };
}
export function slotWidth(T, cfg, index) {
  const g = geometry(T);
  const L = T.buttonLayouts[cfg.buttons.layout] || T.buttonLayouts['01'];
  const slot = L.slots.split(/\s+/)[index] || 'f';
  const editorial = L.editorial || cfg.buttons.style === 'editorial';
  if (slot === 's' || slot === 'b') return { slot, width: slot === 'b' ? g.zone - 16 : g.square, lines: T.buttons.squareMaxLines };
  if (slot === 'h') return { slot, width: g.half, lines: 1 };
  return { slot, width: editorial ? g.editorial : g.full, lines: 1 };
}

// ---------- logo palette ----------
export function extractPalette(img, n = 3) {
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data, buckets = {};
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max > 235 && min > 235) continue; // near white
    if (max < 25) continue; // near black
    const k = [r, g, b].map((v) => Math.round(v / 32)).join(',');
    (buckets[k] ||= { n: 0, r: 0, g: 0, b: 0, sat: 0 });
    const bk = buckets[k]; bk.n++; bk.r += r; bk.g += g; bk.b += b; bk.sat += max - min;
  }
  return Object.values(buckets)
    .map((b) => ({ hex: rgbToHex({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n }), score: b.n * (1 + b.sat / b.n / 64) }))
    .sort((a, b) => b.score - a.score)
    .filter((c, i, arr) => arr.findIndex((o) => contrast(o.hex, c.hex) < 1.25) === i)
    .slice(0, n).map((c) => c.hex);
}

// ---------- sector knowledge ----------
const SECTOR = {
  restaurant: { buttons: ['booking', 'menu', 'location'], fonts: ['Playfair Display', 'Lora'], desc: { en: 'Fresh, seasonal food made with love. Book your table today.', es: 'Cocina fresca y de temporada hecha con cariño. Reserva tu mesa hoy.' } },
  beauty: { buttons: ['booking', 'whatsapp', 'location'], fonts: ['Playfair Display', 'Poppins'], desc: { en: 'Treatments that make you feel your best. Book your appointment.', es: 'Tratamientos para que te sientas genial. Reserva tu cita.' } },
  health: { buttons: ['booking', 'phone', 'location'], fonts: ['Inter', 'Lato'], desc: { en: 'Professional care, close to you. Appointments available this week.', es: 'Atención profesional cerca de ti. Citas disponibles esta semana.' } },
  realestate: { buttons: ['website', 'whatsapp', 'phone'], fonts: ['Montserrat', 'Inter'], desc: { en: 'Helping you buy, sell and rent with confidence.', es: 'Te ayudamos a comprar, vender y alquilar con confianza.' } },
  creative: { buttons: ['website', 'email', 'link'], fonts: ['Space Grotesk', 'Poppins'], desc: { en: 'Design that makes brands click. Let’s create something together.', es: 'Diseño que hace clic. Creemos algo juntos.' } },
  professional: { buttons: ['email', 'phone', 'booking'], fonts: ['Inter', 'Lora'], desc: { en: 'Clear, trusted advice for you and your business.', es: 'Asesoramiento claro y de confianza para ti y tu negocio.' } },
  retail: { buttons: ['shop', 'location', 'whatsapp'], fonts: ['Poppins', 'Montserrat'], desc: { en: 'Visit our shop or buy online. New arrivals every week.', es: 'Visita nuestra tienda o compra online. Novedades cada semana.' } },
  trades: { buttons: ['phone', 'whatsapp', 'location'], fonts: ['Montserrat', 'DM Sans'], desc: { en: 'Reliable local service. Free quotes, call us today.', es: 'Servicio local de confianza. Presupuestos gratis, llámanos hoy.' } },
  general: { buttons: ['website', 'vcard', 'whatsapp'], fonts: ['DM Sans', 'Inter'], desc: { en: 'Get in touch — we’d love to hear from you.', es: 'Escríbenos: nos encantará saber de ti.' } }
};

const L = (en, es) => ({ en, es });
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const urlOk = (v) => { try { const u = new URL(/^https?:/i.test(v) ? v : 'https://' + v); return /\.[a-z]{2,}$/i.test(u.hostname); } catch { return false; } };
const phoneOk = (v) => String(v || '').replace(/\D/g, '').length >= 7;

/**
 * @returns {Array<{id,level:'essential'|'creative',text:{en,es},alts:Array<{label:{en,es},patch:object}>}>}
 * ctx: { T, mode, imgMeta:{banner:{w,h}, avatar:{w,h}}, logoPalette:[hex], lang, scale:{...} }
 */
export function runChecks(cfg, ctx) {
  const { T } = ctx, out = [], th = cfg.theme, b = cfg.business;
  const btnStyle = T.buttonStyles[cfg.buttons.style] || {};
  const editorial = T.buttonLayouts[cfg.buttons.layout]?.editorial || btnStyle.underline;

  // --- contrast (Klicks rules enforced in checkPair)
  if (btnStyle.fill && !editorial) {
    const r = checkPair(th.buttonText, th.brand, 'small');
    if (!r.ok) out.push({ id: `contrast:btn:${th.buttonText}:${th.brand}`, level: 'essential',
      text: L(`Button text is hard to read on your brand colour (${r.ratio}:1, needs ${r.need}:1).`, `El texto de los botones se lee mal sobre tu color de marca (${r.ratio}:1, necesita ${r.need}:1).`),
      alts: uniqAlts([
        { label: L('Black text', 'Texto negro'), patch: { 'theme.buttonText': '#000000' } },
        { label: L('White text', 'Texto blanco'), patch: { 'theme.buttonText': '#ffffff' } },
        { label: L('Darker brand colour', 'Marca más oscura'), patch: { 'theme.brand': fixContrast(th.brand, th.buttonText, 4.5) } }
      ].filter((a) => !a.patch['theme.buttonText'] || checkPair(a.patch['theme.buttonText'], th.brand).ok)) });
  }
  const tx = checkPair(th.text, th.cardBg, 'small');
  if (!tx.ok) out.push({ id: `contrast:text:${th.text}:${th.cardBg}`, level: 'essential',
    text: L(`Your text colour has low contrast on the card background (${tx.ratio}:1).`, `El color del texto tiene poco contraste con el fondo (${tx.ratio}:1).`),
    alts: uniqAlts([
      { label: L('Best of black/white', 'El mejor entre negro/blanco'), patch: { 'theme.text': bestTextOn(th.cardBg) } },
      { label: L('Adjusted tone', 'Tono ajustado'), patch: { 'theme.text': fixContrast(th.text, th.cardBg) } },
      { label: L('Dark grey #252525', 'Gris oscuro #252525'), patch: { 'theme.text': isLight(th.cardBg) ? '#252525' : '#ffffff' } }
    ]) });
  const l2 = th.line2 || th.brand, l2r = checkPair(l2, th.cardBg, 'small');
  if (b.line2 && !l2r.ok) out.push({ id: `contrast:line2:${l2}:${th.cardBg}`, level: 'essential',
    text: L(`Line 2 (${l2}) is small text with low contrast (${l2r.ratio}:1). Brand orange as text only works for large titles.`, `La línea 2 (${l2}) es texto pequeño con poco contraste (${l2r.ratio}:1). El naranja como texto solo funciona en títulos grandes.`),
    alts: uniqAlts([
      { label: L('Darker brand tone', 'Tono de marca más oscuro'), patch: { 'theme.line2': fixContrast(th.brand, th.cardBg) } },
      { label: L('Dark grey', 'Gris oscuro'), patch: { 'theme.line2': isLight(th.cardBg) ? '#252525' : '#b4b3b3' } },
      { label: L('Same as text', 'Igual que el texto'), patch: { 'theme.line2': th.text } }
    ]) });
  if (contrast(th.brand, th.cardBg) < 3 && ((cfg.social.items || []).length || !btnStyle.fill || editorial)) out.push({ id: `contrast:icons:${th.brand}:${th.cardBg}`, level: 'essential',
    text: L('Icons and outlines in your brand colour are hard to see on this background.', 'Los iconos y bordes en tu color de marca se ven poco sobre este fondo.'),
    alts: uniqAlts([
      { label: L('Stronger brand tone', 'Tono de marca más intenso'), patch: { 'theme.brand': fixContrast(th.brand, th.cardBg, 3) } },
      { label: L('Dark card background', 'Fondo de tarjeta oscuro'), patch: { 'theme.cardBg': '#252525', 'theme.text': '#ffffff' } }
    ]) });

  // --- links
  const fallback = { phone: b.phone, whatsapp: b.phone, email: b.email, location: b.address, website: b.website };
  cfg.buttons.items.forEach((it, i) => {
    const v = (it.value || '').trim() || fallback[it.type] || '';
    let bad = false;
    if (it.type === 'vcard') return;
    if (!v) { if ((ctx.step ?? 99) < 3) return; bad = 'empty'; } // don't nag before the Buttons step
    else if ((it.type === 'phone' || it.type === 'whatsapp') && !phoneOk(v)) bad = 'phone';
    else if (it.type === 'email' && !emailOk(v)) bad = 'email';
    else if (['website', 'booking', 'menu', 'shop', 'link'].includes(it.type) && !urlOk(v)) bad = 'url';
    if (bad) out.push({ id: `link:${i}:${it.type}:${v}`, level: 'essential',
      text: bad === 'empty' ? L(`Button “${it.label}” has no link yet.`, `El botón “${it.label}” aún no tiene enlace.`)
        : L(`Button “${it.label}” has an invalid ${bad}: “${v}”.`, `El botón “${it.label}” tiene un ${bad === 'url' ? 'enlace' : bad === 'email' ? 'email' : 'teléfono'} no válido: “${v}”.`),
      alts: [{ label: L('Remove this button', 'Quitar este botón'), patch: { [`buttons.items`]: cfg.buttons.items.filter((_, j) => j !== i) } }] });
    else if (/^http:\/\//i.test(v)) out.push({ id: `https:${i}:${v}`, level: 'essential',
      text: L(`“${it.label}” uses an insecure http:// link.`, `“${it.label}” usa un enlace http:// no seguro.`),
      alts: [{ label: L('Use https://', 'Usar https://'), patch: { [`buttons.items.${i}.value`]: v.replace(/^http:/i, 'https:') } }] });
  });
  (cfg.social.items || []).forEach((s, i) => {
    const ok = s.network === 'whatsapp' ? phoneOk(s.url) : s.network === 'email' ? emailOk(s.url) : urlOk(s.url);
    if (s.url && !ok) out.push({ id: `social:${i}:${s.url}`, level: 'essential',
      text: L(`The ${s.network} link looks wrong: “${s.url}”.`, `El enlace de ${s.network} parece incorrecto: “${s.url}”.`),
      alts: [{ label: L('Remove this network', 'Quitar esta red'), patch: { 'social.items': cfg.social.items.filter((_, j) => j !== i) } }] });
  });

  // --- long texts (real width with the selected font)
  const font = th.font, g = geometry(T);
  if (b.line1 && (textWidth(b.line1, font, T.identity.line1Size, T.identity.line1Weight) > g.content || b.line1.length > T.identity.maxCharsLine1)) {
    const fit = wordCut(fitText(b.line1, font, T.identity.line1Size, T.identity.line1Weight, g.content), T.identity.maxCharsLine1);
    out.push({ id: `long:line1:${b.line1}:${font}`, level: 'essential', text: L(`The name is too long for one line (max ${T.identity.maxCharsLine1} characters).`, `El nombre es demasiado largo para una línea (máx. ${T.identity.maxCharsLine1} caracteres).`),
      alts: [{ label: L(`Shorten to “${fit}”`, `Acortar a “${fit}”`), patch: { 'business.line1': fit } }] });
  }
  if (b.description) {
    const n = countLines(b.description, font, T.description.size, 400, g.content);
    if (n > T.description.maxLines || b.description.length > T.description.maxChars) {
      const fit = wordCut(fitText(b.description, font, T.description.size, 400, g.content, T.description.maxLines), T.description.maxChars);
      out.push({ id: `long:desc:${b.description}:${font}`, level: 'essential',
        text: L(`The description uses ${n} lines (max ${T.description.maxLines}); the rest would be cut.`, `La descripción ocupa ${n} líneas (máx. ${T.description.maxLines}); el resto se cortaría.`),
        alts: [{ label: L('Trim to fit', 'Recortar para que quepa'), patch: { 'business.description': fit } }] });
    }
  }
  cfg.buttons.items.forEach((it, i) => {
    if (i >= maxButtons(T, cfg.buttons.layout)) return;
    const sw = slotWidth(T, cfg, i);
    const w = it.highlight ? T.buttons.highlightWeight : T.buttons.fontWeight;
    if (countLines(it.label, font, T.buttons.fontSize, w, sw.width) > sw.lines || textWidth(it.label, font, T.buttons.fontSize, w) > sw.width * sw.lines) {
      const fit = fitText(it.label, font, T.buttons.fontSize, w, sw.width, sw.lines);
      out.push({ id: `long:btn:${i}:${it.label}:${cfg.buttons.layout}:${font}`, level: 'essential',
        text: L(`The text “${it.label}” is too long for its button.`, `El texto “${it.label}” es demasiado largo para su botón.`),
        alts: [{ label: L(`Use “${fit}”`, `Usar “${fit}”`), patch: { [`buttons.items.${i}.label`]: fit } }] });
    }
  });
  if (cfg.buttons.items.length > maxButtons(T, cfg.buttons.layout)) {
    const n = maxButtons(T, cfg.buttons.layout);
    out.push({ id: `toomany:${cfg.buttons.layout}:${cfg.buttons.items.length}`, level: 'essential',
      text: L(`This layout shows ${n} buttons; you have ${cfg.buttons.items.length}.`, `Esta distribución muestra ${n} botones; tienes ${cfg.buttons.items.length}.`),
      alts: uniqAlts([
        { label: L('Use an 8-button layout', 'Usar una distribución de 8'), patch: { 'buttons.layout': '02' } },
        { label: L(`Keep the first ${n}`, `Dejar los primeros ${n}`), patch: { 'buttons.items': cfg.buttons.items.slice(0, n) } }
      ].filter((a) => !a.patch['buttons.layout'] || cfg.buttons.items.length <= 8)) });
  }

  // --- image quality
  const im = ctx.imgMeta || {};
  if (cfg.banner.type === 'image' && im.banner && im.banner.w < T.limits.minBannerPx) out.push({ id: `img:banner:${im.banner.w}`, level: 'essential',
    text: L(`Your banner image is small (${im.banner.w}px wide) and may look blurry. ${T.limits.minBannerPx}px+ recommended.`, `La imagen del banner es pequeña (${im.banner.w}px) y puede verse borrosa. Se recomiendan ${T.limits.minBannerPx}px o más.`),
    alts: [{ label: L('Use a pre-designed banner', 'Usar un banner prediseñado'), patch: { 'banner.type': 'preset' } }, { label: L('Use a solid colour', 'Usar un color sólido'), patch: { 'banner.type': 'color', 'banner.color': th.brand } }] });
  if (cfg.avatar.mode !== 'none' && cfg.avatar.image && im.avatar && Math.min(im.avatar.w, im.avatar.h) < T.limits.minAvatarPx) out.push({ id: `img:avatar:${im.avatar.w}`, level: 'essential',
    text: L(`Your logo/photo is small (${im.avatar.w}×${im.avatar.h}px) and may look blurry.`, `Tu logo/foto es pequeño (${im.avatar.w}×${im.avatar.h}px) y puede verse borroso.`),
    alts: [{ label: L('Hide it (logo in banner)', 'Ocultarlo (logo en el banner)'), patch: { 'avatar.mode': 'none' } }] });

  // --- scale (Design Review)
  if (ctx.scale && ctx.scale.below) out.push({ id: `scale:${ctx.scale.key}`, level: 'essential',
    text: L(`With this content the card would shrink below the minimum on ${ctx.scale.below} and need scrolling.`, `Con este contenido la tarjeta se reduciría por debajo del mínimo en ${ctx.scale.below} y necesitaría scroll.`),
    alts: uniqAlts([
      b.description ? { label: L('Remove the description', 'Quitar la descripción'), patch: { 'business.description': '' } } : null,
      cfg.social.header ? { label: L('Remove the social heading', 'Quitar el encabezado de redes'), patch: { 'social.header': '' } } : null
    ].filter(Boolean)) });

  if (ctx.mode === 'creative') {
    const sec = SECTOR[b.sector] || SECTOR.general;
    const have = new Set(cfg.buttons.items.map((x) => x.type));
    const missing = sec.buttons.filter((t) => !have.has(t));
    const room = maxButtons(T, cfg.buttons.layout) - cfg.buttons.items.length;
    if (missing.length && room > 0) out.push({ id: `sector:buttons:${b.sector}:${missing.join(',')}`, level: 'creative',
      text: L('Cards in your sector usually include these buttons:', 'Las tarjetas de tu sector suelen incluir estos botones:'),
      alts: missing.slice(0, 3).map((t) => ({ label: L(`Add “${ctx.strings.en.btnTypes[t]}”`, `Añadir “${ctx.strings.es.btnTypes[t]}”`),
        patch: { 'buttons.items': [...cfg.buttons.items, { type: t, label: ctx.strings[ctx.lang].btnTypes[t], value: '', highlight: false }] } })) });
    if (!sec.fonts.includes(th.font)) out.push({ id: `sector:font:${b.sector}:${th.font}`, level: 'creative',
      text: L('A font pairing that suits your sector:', 'Una tipografía que encaja con tu sector:'),
      alts: sec.fonts.map((f) => ({ label: L(f, f), patch: { 'theme.font': f } })) });
    if (!b.description) out.push({ id: `sector:desc:${b.sector}`, level: 'creative',
      text: L('A short description helps people know what you do.', 'Una descripción corta ayuda a saber a qué te dedicas.'),
      alts: [{ label: L('Use a suggested text', 'Usar un texto sugerido'), patch: { 'business.description': sec.desc[ctx.lang] } }] });
    const pal = (ctx.logoPalette || []).filter((c) => c.toLowerCase() !== th.brand.toLowerCase());
    if (pal.length) out.push({ id: `logo:${(ctx.logoPalette || []).join(',')}`, level: 'creative',
      text: L('Palettes taken from your logo:', 'Paletas sacadas de tu logo:'),
      alts: pal.slice(0, 3).map((c) => ({ label: L(c, c), swatch: c, patch: { 'theme.brand': c, 'theme.buttonText': bestTextOn(c), 'theme.line2': fixContrast(c, th.cardBg) } })) });
  }
  return out.filter((s) => s.alts && s.alts.length);
}

function uniqAlts(alts) {
  const seen = new Set();
  return alts.filter((a) => { const k = JSON.stringify(a.patch); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
}
