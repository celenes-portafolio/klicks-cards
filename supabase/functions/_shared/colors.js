// Colour helpers shared by the card renderer, the builder assistant and the admin panel.
export function hexToRgb(hex) {
  let h = String(hex || '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length === 8) h = h.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(h)) return { r: 0, g: 0, b: 0 };
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
export function rgbToHex({ r, g, b }) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
export function rgba(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export function isLight(hex) { return luminance(hex) > 0.4; }
export function bestTextOn(bg) { return contrast(bg, '#000000') >= contrast(bg, '#ffffff') ? '#000000' : '#ffffff'; }
export function shade(hex, amt) {
  const { r, g, b } = hexToRgb(hex);
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  return rgbToHex({ r: r + (t - r) * p, g: g + (t - g) * p, b: b + (t - b) * p });
}
/** Darken/lighten `fg` until it reaches `min` contrast on `bg` (keeps the hue). */
export function fixContrast(fg, bg, min = 4.5) {
  const dir = isLight(bg) ? -1 : 1;
  for (let i = 1; i <= 20; i++) {
    const c = shade(fg, dir * i * 0.05);
    if (contrast(c, bg) >= min) return c;
  }
  return bestTextOn(bg);
}

/**
 * Text roles and the minimum ratio each needs.
 * "large" = big or bold titles (WCAG large text, 3:1); "small" = body/button text (4.5:1).
 * Klicks brand rules (Design System): on #ff4000 use black text (~6:1); white on orange only large/bold;
 * orange as text on white only for large titles; #b4b3b3 never as text on white.
 */
export function checkPair(fg, bg, size = 'small') {
  const ratio = contrast(fg, bg);
  const need = size === 'large' ? 3 : 4.5;
  const notes = [];
  const F = fg.toLowerCase(), B = bg.toLowerCase();
  if (B === '#ff4000' && F === '#ffffff' && size !== 'large') notes.push('white-on-orange-small');
  if (F === '#ff4000' && isLight(B) && size !== 'large') notes.push('orange-text-small');
  if (F === '#b4b3b3' && isLight(B)) notes.push('lightgrey-text-on-light');
  return { ok: ratio >= need && notes.length === 0, ratio: Math.round(ratio * 10) / 10, need, notes };
}
