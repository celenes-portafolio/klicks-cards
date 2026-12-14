// The card renderer must be IDENTICAL in the builder preview and in the publish function.
// Source of truth: app/shared/. This copies it into supabase/functions/_shared/ (run before `supabase functions deploy`).
import { copyFile } from 'node:fs/promises';
const files = ['card-renderer.js', 'icons.js', 'colors.js', 'design-tokens.json'];
for (const f of files) await copyFile(new URL(`../app/shared/${f}`, import.meta.url), new URL(`../supabase/functions/_shared/${f}`, import.meta.url));
console.log('Synced', files.join(', '));
