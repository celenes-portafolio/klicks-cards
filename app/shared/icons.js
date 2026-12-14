// Duotone icon set — the only icon family of the system (buttons + social).
// Each icon = secondary layer (rendered at 30 % opacity) + primary layer (100 %), same colour.
// PLACEHOLDER GLYPHS: replace the paths with the final approved Duotone set; nothing else changes.
const CIRCLE = 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z';
const RSQUARE = 'M6 2h12a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z';

export const ICONS = {
  phone: { bg: 'M15 2a7 7 0 0 1 7 7h-2a5 5 0 0 0-5-5zM15 6a3 3 0 0 1 3 3h-2a1 1 0 0 0-1-1z', fg: 'M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z' },
  whatsapp: { bg: 'M12 2a10 10 0 0 0-8.7 15L2 22l5.1-1.3A10 10 0 1 0 12 2z', fg: 'M8.5 7c.3 0 .6 0 .8.5l1 2.3c.1.3 0 .6-.2.8l-.7.8c.8 1.5 2 2.7 3.5 3.5l.8-.7c.2-.2.5-.3.8-.2l2.3 1c.5.2.5.5.5.8 0 1.2-1.2 2.2-2.6 2.2C10.9 18 6 13.1 6 9.6 6 8.2 7.3 7 8.5 7z' },
  email: { bg: 'M3 6h18v12H3z', fg: 'M3 6h18v1.5l-9 7-9-7zM3 10l9 7 9-7v8H3z' },
  website: { bg: CIRCLE, fg: 'M12 2c2.8 2.6 4 6 4 10s-1.2 7.4-4 10c-2.8-2.6-4-6-4-10s1.2-7.4 4-10zm0 2.8C10.6 6.6 10 9 10 12s.6 5.4 2 7.2c1.4-1.8 2-4.2 2-7.2s-.6-5.4-2-7.2zM2.5 11h19v2h-19z' },
  location: { bg: 'M12 19c3.3 0 6 .9 6 2s-2.7 2-6 2-6-.9-6-2 2.7-2 6-2z', fg: 'M12 2a7 7 0 0 1 7 7c0 5-7 12-7 12S5 14 5 9a7 7 0 0 1 7-7zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z' },
  vcard: { bg: 'M2 5h20v14H2z', fg: 'M8 8a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM4 17c0-2.2 1.8-3.5 4-3.5s4 1.3 4 3.5zM14 9h6v1.6h-6zM14 12.5h5v1.6h-5z' },
  booking: { bg: 'M3 5h18v16H3z', fg: 'M3 5h18v4H3zM7 2h2v5H7zM15 2h2v5h-2zM7 12h3v3H7zM11.5 12h3v3h-3zM7 16.5h3v3H7z' },
  link: { bg: 'M10 14a5 5 0 0 1 0-7l2-2a5 5 0 0 1 7 7l-1 1-1.4-1.4 1-1a3 3 0 0 0-4.2-4.2l-2 2a3 3 0 0 0 0 4.2z', fg: 'M14 10a5 5 0 0 1 0 7l-2 2a5 5 0 0 1-7-7l1-1 1.4 1.4-1 1a3 3 0 0 0 4.2 4.2l2-2a3 3 0 0 0 0-4.2z' },
  menu: { bg: 'M4 3h16v18H4z', fg: 'M7 7h10v2H7zM7 11h10v2H7zM7 15h6v2H7z' },
  shop: { bg: 'M4 8h16l-1.5 13h-13z', fg: 'M8 8V7a4 4 0 0 1 8 0v1h-2V7a2 2 0 0 0-4 0v1z' },
  arrow: { bg: 'M4 11h12v2H4z', fg: 'M13 6l6 6-6 6-1.4-1.4L16.2 12l-4.6-4.6z' },
  instagram: { bg: RSQUARE, fg: 'M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17.3 5.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z' },
  facebook: { bg: CIRCLE, fg: 'M13.5 22v-7.5h2.5l.4-3h-2.9V9.6c0-.9.3-1.5 1.5-1.5h1.5V5.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8v3h2.6V22z' },
  linkedin: { bg: RSQUARE, fg: 'M6 9.5h2.6V18H6zM7.3 5.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM10.3 9.5h2.5v1.2c.4-.7 1.3-1.4 2.7-1.4 2.7 0 3.2 1.8 3.2 4.1V18h-2.6v-4.1c0-1 0-2.2-1.4-2.2s-1.6 1-1.6 2.2V18h-2.6z' },
  tiktok: { bg: CIRCLE, fg: 'M14 4h2.4c.2 1.6 1.3 2.8 3 3v2.4c-1.1 0-2.1-.3-3-.9v5.8a4.8 4.8 0 1 1-4.8-4.8h.4v2.5h-.4a2.3 2.3 0 1 0 2.4 2.3z' },
  x: { bg: RSQUARE, fg: 'M6 5h3.4l3.1 4.4L16.3 5H18l-4.7 5.5L18.5 19h-3.4l-3.4-4.8L7.5 19H5.8l5.1-5.9z' },
  youtube: { bg: 'M3 7.5C3 6 4 5 5.5 5h13C20 5 21 6 21 7.5v9c0 1.5-1 2.5-2.5 2.5h-13C4 19 3 18 3 16.5z', fg: 'M10 9l5 3-5 3z' },
  pinterest: { bg: CIRCLE, fg: 'M12.3 5C8.4 5 6.5 7.8 6.5 10.1c0 1.4.5 2.7 1.7 3.1.2.1.4 0 .4-.2l.2-.7c.1-.2 0-.3-.1-.5-.4-.4-.6-1-.6-1.8 0-2.3 1.7-4.3 4.5-4.3 2.4 0 3.8 1.5 3.8 3.5 0 2.6-1.2 4.8-2.9 4.8-.9 0-1.6-.8-1.4-1.7.3-1.1.8-2.4.8-3.2 0-.7-.4-1.4-1.2-1.4-1 0-1.7 1-1.7 2.3 0 .8.3 1.4.3 1.4L9.1 18c-.3 1.4 0 3.1 0 3.3h.2c.1-.2 1.3-1.7 1.7-3.2l.6-2.4c.3.6 1.2 1.1 2.2 1.1 2.9 0 4.8-2.6 4.8-6.1C18.6 7.6 16.3 5 12.3 5z' },
  telegram: { bg: CIRCLE, fg: 'M5.5 11.6l11.3-4.4c.5-.2 1 .1.8.9l-1.9 9.1c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-3 5.4-4.9c.2-.2 0-.3-.3-.1l-6.7 4.2-2.9-.9c-.6-.2-.6-.6.1-.9z' }
};

export const BUTTON_TYPES = ['phone', 'whatsapp', 'email', 'website', 'location', 'vcard', 'booking', 'menu', 'shop', 'link'];
export const SOCIAL_NETWORKS = ['instagram', 'facebook', 'linkedin', 'tiktok', 'x', 'youtube', 'pinterest', 'telegram', 'whatsapp', 'website'];

export function iconSVG(name, size = 18, secondaryOpacity = 0.3) {
  const i = ICONS[name] || ICONS.link;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor" fill-rule="evenodd"><path opacity="${secondaryOpacity}" d="${i.bg}"/><path d="${i.fg}"/></svg>`;
}
