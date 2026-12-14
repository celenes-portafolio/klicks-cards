// Klicks Digital Card renderer — config (JSON) + design tokens -> standalone HTML.
// Pure string functions, no DOM: used by the builder preview (browser) AND the publish Edge Function (Deno).
// The card is NEVER hand-coded: change the config or the tokens, then re-render.
import { iconSVG } from './icons.js';
import { rgba, isLight, bestTextOn } from './colors.js';

export const CONFIG_VERSION = 1;

export function defaultConfig() {
  return {
    version: CONFIG_VERSION,
    business: { sector: 'general', line1: '', line2: '', description: '', phone: '', email: '', website: '', address: '', company: '' },
    banner: { type: 'preset', preset: 'k3', color: '#252525', image: null, transition: 'curve' },
    avatar: { mode: 'photo', image: null, shape: 'circle', position: 'left', border: true, shadow: false },
    identity: { align: 'left' },
    buttons: { layout: '01', style: 'capsule', items: [
      { type: 'phone', label: 'Call me', value: '', highlight: true },
      { type: 'whatsapp', label: 'WhatsApp', value: '', highlight: false },
      { type: 'email', label: 'Email', value: '', highlight: false },
      { type: 'vcard', label: 'Save contact', value: '', highlight: false }
    ] },
    social: { header: 'Follow Us', shape: 'circle', items: [] },
    theme: { brand: '#ff4000', text: '#000000', line2: '', cardBg: '#ffffff', pageBg: '#efefef', buttonText: '#000000', font: 'DM Sans', bannerFont: 'Inter' },
    layout: { socialFirst: false }
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function normalizeUrl(u) {
  const v = String(u || '').trim();
  if (!v) return '';
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (/^[a-z]+:/i.test(v)) return ''; // block javascript:, data: etc.
  return 'https://' + v.replace(/^\/+/, '');
}
export const digits = (p) => String(p || '').replace(/[^\d+]/g, '');

export function buttonHref(btn, cfg, opts = {}) {
  const v = (btn.value || '').trim();
  const b = cfg.business || {};
  switch (btn.type) {
    case 'phone': { const n = digits(v || b.phone); return n ? 'tel:' + n : ''; }
    case 'whatsapp': { const n = digits(v || b.phone).replace('+', ''); return n ? 'https://wa.me/' + n : ''; }
    case 'email': { const e = v || b.email; return e ? 'mailto:' + e : ''; }
    case 'location': { const a = v || b.address; return a ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(a) : ''; }
    case 'vcard': return opts.vcardHref || 'contact.vcf';
    case 'website': return normalizeUrl(v || b.website);
    default: return normalizeUrl(v);
  }
}

export function socialHref(item) {
  if (item.network === 'whatsapp') { const n = digits(item.url).replace('+', ''); return n ? 'https://wa.me/' + n : ''; }
  return normalizeUrl(item.url);
}

export function fontsHref(cfg) {
  const fams = [...new Set([cfg.theme.font || 'DM Sans', cfg.theme.bannerFont || 'Inter'])];
  return 'https://fonts.googleapis.com/css2?' + fams.map((f) => 'family=' + f.replace(/ /g, '+') + ':wght@400;500;700;800').join('&') + '&display=swap';
}

const TRANSITIONS = {
  curve: 'M0 24 Q180 -8 360 24 Z',
  wave: 'M0 14 C60 0 120 28 180 14 S300 0 360 14 V24 H0 Z',
  diagonal: 'M0 24 L360 2 V24 Z'
};

function slotList(tokens, layoutId) {
  const L = tokens.buttonLayouts[layoutId] || tokens.buttonLayouts['01'];
  return { slots: L.slots.split(/\s+/), editorial: !!L.editorial };
}
export function maxButtons(tokens, layoutId) { return slotList(tokens, layoutId).slots.length; }

function vcardEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
export function renderVCard(cfg) {
  const b = cfg.business || {};
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + vcardEscape(b.line1 || b.company || 'Contact')];
  if (b.company) lines.push('ORG:' + vcardEscape(b.company));
  if (b.line2) lines.push('TITLE:' + vcardEscape(b.line2));
  if (b.phone) lines.push('TEL;TYPE=CELL:' + digits(b.phone));
  if (b.email) lines.push('EMAIL;TYPE=INTERNET:' + b.email);
  if (b.website) lines.push('URL:' + normalizeUrl(b.website));
  if (b.address) lines.push('ADR;TYPE=WORK:;;' + vcardEscape(b.address) + ';;;;');
  if (b.description) lines.push('NOTE:' + vcardEscape(b.description));
  lines.push('END:VCARD');
  return lines.join('\r\n') + '\r\n';
}

/**
 * @param cfg card config
 * @param T design tokens
 * @param opts { resolveImage(ref)->url, vcardHref, title, preview:boolean, canonicalUrl }
 */
export function renderCard(cfg, T, opts = {}) {
  const resolve = opts.resolveImage || ((r) => r);
  const th = { ...defaultConfig().theme, ...(cfg.theme || {}) };
  const b = cfg.business || {};
  const C = T.card, BT = T.buttons, A = T.avatar, S = T.social, F = T.footer;
  const brand = th.brand, cardBg = th.cardBg;
  const footerColor = isLight(cardBg) ? '#252525' : '#b4b3b3';
  const line2Color = th.line2 || brand;
  const style = T.buttonStyles[cfg.buttons?.style] || T.buttonStyles.capsule;
  const { slots, editorial: forcedEditorial } = slotList(T, cfg.buttons?.layout || '01');
  const editorial = forcedEditorial || !!style.underline;
  const btnFill = style.fill && !editorial;
  const btnTextColor = btnFill ? (th.buttonText || bestTextOn(brand)) : th.text;
  const btnIconColor = btnFill ? btnTextColor : brand;
  const zoneH = BT.zoneRows * BT.height + (BT.zoneRows - 1) * BT.gap;

  // ---- banner
  let bannerBg;
  const bn = cfg.banner || {};
  if (bn.type === 'image' && bn.image) bannerBg = `url("${esc(resolve(bn.image))}") center/cover no-repeat`;
  else if (bn.type === 'color') bannerBg = bn.color || brand;
  else bannerBg = T.bannerPresets[bn.preset] || T.bannerPresets.k1;
  const tPath = TRANSITIONS[bn.transition];
  const transition = tPath ? `<svg class="kc-tr" viewBox="0 0 360 24" preserveAspectRatio="none" aria-hidden="true"><path d="${tPath}" fill="${esc(cardBg)}"/></svg>` : '';

  // ---- avatar
  const av = cfg.avatar || {};
  const hasAvatar = av.mode !== 'none' && !!av.image;
  const avTop = T.banner.height - A.size * (A.overlapPct / 100);
  const avPos = av.position === 'center' ? 'left:50%;transform:translateX(-50%)' : av.position === 'right' ? `right:${A.sideInsetPct}%` : `left:${A.sideInsetPct}%`;
  const avatar = hasAvatar
    ? `<div class="kc-av" style="top:${avTop}px;${avPos}"><img src="${esc(resolve(av.image))}" alt="${esc(b.line1 || 'Logo')}"></div>`
    : '';
  const identityTop = hasAvatar ? A.size * (1 - A.overlapPct / 100) + C.elementGap : C.sectionGap;

  // ---- buttons
  const items = (cfg.buttons?.items || []).slice(0, slots.length);
  const btns = slots.map((slot, i) => {
    const it = items[i];
    if (!it) return `<span class="kc-b kc-sl-${slot} kc-empty" aria-hidden="true"></span>`;
    const href = buttonHref(it, cfg, opts);
    const big = slot === 's' || slot === 'b';
    const ext = /^https?:/.test(href) ? ' target="_blank" rel="noopener"' : '';
    const dl = it.type === 'vcard' ? ' download="contact.vcf"' : '';
    const label = esc(it.label || '');
    const arrow = editorial ? `<span class="kc-arr">${iconSVG('arrow', 14)}</span>` : '';
    return `<a class="kc-b kc-sl-${slot}${big ? ' kc-tile' : ''}${it.highlight ? ' kc-hl' : ''}" href="${esc(href || '#')}"${ext}${dl}>`
      + `<span class="kc-ic">${iconSVG(it.type, slot === 'b' ? 26 : BT.iconSize)}</span><span class="kc-lb">${label}</span>${arrow}</a>`;
  }).join('');

  // ---- social
  const soc = (cfg.social?.items || []).filter((s) => s.url).slice(0, S.max);
  const socialHtml = soc.length ? `<section class="kc-soc">${cfg.social.header ? `<h2 class="kc-sh"><span>${esc(cfg.social.header)}</span></h2>` : ''}<div class="kc-si">${soc.map((s) =>
    `<a href="${esc(socialHref(s))}" target="_blank" rel="noopener" aria-label="${esc(s.network)}" class="kc-so kc-so-${esc(cfg.social.shape || 'circle')}">${iconSVG(s.network, cfg.social.shape === 'none' ? 22 : S.iconSize)}</a>`).join('')}</div></section>` : '';
  const buttonsHtml = `<nav class="kc-btns${editorial ? ' kc-ed' : ''}" aria-label="Contact">${btns}</nav>`;
  const order = cfg.layout?.socialFirst ? socialHtml + buttonsHtml : buttonsHtml + socialHtml;

  const align = cfg.identity?.align || 'left';
  const radius = editorial ? 0 : style.radius;
  const title = esc(opts.title || [b.line1, b.line2].filter(Boolean).join(' · ') || 'Digital card');

  const css = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{min-height:100%;overflow-x:hidden;max-width:100%;background:${esc(th.pageBg)};font-family:'${esc(th.font)}',system-ui,sans-serif;-webkit-text-size-adjust:100%}
body{display:flex;justify-content:center;align-items:flex-start;padding:24px 0;overflow-x:hidden}
#kcw{width:min(${C.maxDesktopWidth}px,100%);overflow:visible}
.kc{position:relative;width:100%;min-height:${C.minHeight}px;background:${esc(cardBg)};border-radius:${C.radius}px;box-shadow:${C.shadow};overflow:hidden;color:${esc(th.text)};padding-bottom:${F.marginBottom}px;display:flex;flex-direction:column}
.kc-bn{position:relative;height:${T.banner.height}px;background:${bannerBg};flex:none}
.kc-tr{position:absolute;left:0;bottom:-1px;width:100%;height:24px;display:block}
.kc-av{position:absolute;width:${A.size}px;height:${A.size}px;border-radius:${av.shape === 'square' ? A.squareRadius + 'px' : '50%'};overflow:hidden;background:#fff;${av.border !== false ? `border:${A.border}px solid ${A.borderColor};` : ''}${av.shadow ? 'box-shadow:0 6px 16px rgba(0,0,0,.25);' : ''}z-index:2}
.kc-av img{width:100%;height:100%;object-fit:cover;display:block}
.kc-ct{width:${C.contentWidthPct}%;margin:${identityTop}px auto 0;display:flex;flex-direction:column;gap:${C.sectionGap}px;flex:1}
.kc-id{text-align:${align}}
.kc-l1{font-size:${T.identity.line1Size}px;font-weight:${T.identity.line1Weight};line-height:${T.identity.lineHeight};overflow-wrap:anywhere}
.kc-l2{font-size:${T.identity.line2Size}px;font-weight:${T.identity.line2Weight};color:${esc(line2Color)};line-height:${T.identity.lineHeight};margin-top:2px}
.kc-ds{font-size:${T.description.size}px;line-height:${T.description.lineHeight};text-align:${align};display:-webkit-box;-webkit-line-clamp:${T.description.maxLines};-webkit-box-orient:vertical;overflow:hidden}
.kc-btns{width:${C.buttonsWidthPct}%;margin:0 auto;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:${BT.height}px;gap:${BT.gap}px;height:${zoneH}px;grid-auto-flow:row dense}
.kc-b{display:flex;align-items:center;gap:8px;padding:0 ${BT.paddingX}px;min-width:0;text-decoration:none;font-size:${BT.fontSize}px;font-weight:${BT.fontWeight};border-radius:${radius}px;color:${esc(btnTextColor)};${btnFill ? `background:${esc(brand)};` : `border:1.5px solid ${esc(brand)};background:transparent;`}line-height:1.2}
.kc-b .kc-ic{color:${esc(btnIconColor)};display:flex;flex:none}
.kc-lb{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kc-hl{font-weight:${BT.highlightWeight}}
.kc-sl-f{grid-column:span 2;justify-content:center}
.kc-sl-h{grid-column:span 1;justify-content:center}
.kc-sl-s{grid-column:span 1;grid-row:span 2}
.kc-sl-b{grid-column:span 2;grid-row:span 2}
.kc-b.kc-tile{flex-direction:column;justify-content:center;text-align:center;padding:8px;gap:6px}
.kc-tile .kc-lb{white-space:normal;display:-webkit-box;-webkit-line-clamp:${BT.squareMaxLines};-webkit-box-orient:vertical}
.kc-empty{visibility:hidden}
.kc-ed .kc-b{border:0;border-bottom:1px solid ${esc(rgba(brand, 0.5))};border-radius:0;background:transparent;color:${esc(th.text)};justify-content:flex-start;padding:0 2px}
.kc-ed .kc-b .kc-ic{color:${esc(brand)}}
.kc-ed .kc-tile{justify-content:center;align-items:flex-start;text-align:left}
.kc-arr{margin-left:auto;color:${esc(brand)};display:flex}
.kc-soc{display:flex;flex-direction:column;gap:${C.elementGap}px}
.kc-sh{display:flex;align-items:center;gap:10px;font-size:${S.headerSize}px;letter-spacing:${S.headerSpacing}px;font-weight:700;text-transform:uppercase;text-align:center}
.kc-sh::before,.kc-sh::after{content:"";flex:1;height:1px;background:${esc(rgba(isLight(cardBg) ? '#b4b3b3' : '#ffffff', 0.6))}}
.kc-si{display:flex;justify-content:center;gap:${S.gap}px;flex-wrap:wrap}
.kc-so{width:${S.iconBox}px;height:${S.iconBox}px;display:flex;align-items:center;justify-content:center;color:${esc(brand)};background:${esc(rgba(brand, 0.15))}}
.kc-so-circle{border-radius:50%}.kc-so-square{border-radius:6px}.kc-so-none{background:transparent}
.kc-ft{margin-top:auto;padding-top:${C.sectionGap}px;text-align:center;font-size:${F.size}px;font-weight:${F.weight}}
.kc-ft a{color:${footerColor};text-decoration:none}
a:focus-visible{outline:2px solid ${esc(brand)};outline-offset:2px}
@media (max-width:${C.mobileBreakpoint}px){
 body{padding:0;display:block}
 #kcw{width:100%}
 .kc{border-radius:0;box-shadow:none;min-height:100dvh}
}`;

  // Mobile fit: scale the whole card (keeping master proportions) instead of scrolling; never below minScale.
  // W is measured AFTER resetting, from the wrapper, because a wider-than-screen card can enlarge innerWidth on phones.
  const fit = `(function(){var M=${C.minScale},BP=${C.mobileBreakpoint},busy=false;function fit(){if(busy)return;busy=true;var w=document.getElementById('kcw'),c=document.getElementById('kc');c.style.transform='';c.style.width='';c.style.minHeight='';w.style.height='';w.style.overflow='';window.__kcScale=1;var W=w.getBoundingClientRect().width;if(document.documentElement.clientWidth>BP){busy=false;return;}var vh=window.visualViewport?visualViewport.height:innerHeight;c.style.minHeight='0';var h=c.offsetHeight,s=Math.min(1,vh/h);if(s<M)s=M;if(s<1){for(var i=0;i<2;i++){c.style.width=(W/s)+'px';h=c.offsetHeight;s=Math.max(M,Math.min(1,vh/h));}c.style.width=(W/s)+'px';c.style.transformOrigin='0 0';c.style.transform='scale('+s+')';c.style.minHeight=Math.max(h,vh/s)+'px';w.style.height=Math.max(h*s,vh)+'px';w.style.overflow='hidden';}else{c.style.minHeight=vh+'px';}window.__kcScale=s;setTimeout(function(){busy=false;},50);}addEventListener('resize',fit);addEventListener('load',fit);if(document.fonts)document.fonts.ready.then(fit);fit();})();`;

  return `<!DOCTYPE html>
<html lang="${esc(opts.lang || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${esc(b.description || title)}">
${opts.canonicalUrl ? `<link rel="canonical" href="${esc(opts.canonicalUrl)}"><meta property="og:url" content="${esc(opts.canonicalUrl)}">` : ''}
<meta property="og:title" content="${title}">
<meta name="theme-color" content="${esc(brand)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(fontsHref({ theme: th }))}">
<style>${css}</style>
</head>
<body>
<div id="kcw"><main id="kc" class="kc">
<header class="kc-bn" style="font-family:'${esc(th.bannerFont)}',sans-serif">${transition}</header>
${avatar}
<div class="kc-ct">
<section class="kc-id">${b.line1 ? `<h1 class="kc-l1">${esc(b.line1)}</h1>` : ''}${b.line2 ? `<p class="kc-l2">${esc(b.line2)}</p>` : ''}</section>
${b.description ? `<p class="kc-ds">${esc(b.description)}</p>` : ''}
${order}
<footer class="kc-ft"><a href="${esc(F.url)}" target="_blank" rel="noopener">${esc(F.text)}</a></footer>
</div>
</main></div>
<script>${fit}</script>
</body>
</html>`;
}
