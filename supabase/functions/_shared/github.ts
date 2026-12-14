// GitHub publishing via the REST API (GitHub Pages serves the result). Secret: GITHUB_TOKEN
// (fine-grained token limited to the Klicks account: Contents RW, Pages RW, Administration RW for custom-domain repos).
import { env, HttpError } from './util.ts';

const API = 'https://api.github.com';
async function gh(path: string, init: RequestInit = {}, okStatuses: number[] = []) {
  const r = await fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${env('GITHUB_TOKEN')}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'klicks-cards', ...(init.headers || {}) },
  });
  if (!r.ok && !okStatuses.includes(r.status)) throw new HttpError(502, `GitHub ${r.status} ${path}: ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}

export type GhFile = { path: string; content: Uint8Array | string };
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/** One atomic commit with all files (adds/overwrites). `remove` = paths to delete. */
export async function commitFiles(owner: string, repo: string, branch: string, files: GhFile[], message: string, remove: string[] = []) {
  const ref = await gh(`/repos/${owner}/${repo}/git/ref/heads/${branch}`);
  const parent = await gh(`/repos/${owner}/${repo}/git/commits/${ref.object.sha}`);
  const tree: any[] = [];
  for (const f of files) {
    const bytes = typeof f.content === 'string' ? new TextEncoder().encode(f.content) : f.content;
    const blob = await gh(`/repos/${owner}/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: b64(bytes), encoding: 'base64' }) });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  remove.forEach((p) => tree.push({ path: p, mode: '100644', type: 'blob', sha: null }));
  if (!tree.length) return null;
  const t = await gh(`/repos/${owner}/${repo}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: parent.tree.sha, tree }) });
  const c = await gh(`/repos/${owner}/${repo}/git/commits`, { method: 'POST', body: JSON.stringify({ message, tree: t.sha, parents: [parent.sha] }) });
  await gh(`/repos/${owner}/${repo}/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) });
  return c.sha;
}

export async function listFolder(owner: string, repo: string, branch: string, folder: string) {
  const t = await gh(`/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`);
  return (t.tree || []).filter((e: any) => e.type === 'blob' && e.path.startsWith(folder.replace(/\/?$/, '/'))).map((e: any) => e.path as string);
}

/**
 * Custom domains: GitHub Pages allows ONE domain per repository, so each client domain gets its own small repo
 * (created automatically, named card-<slug>) with a CNAME. The client adds one CNAME record → <owner>.github.io.
 */
export async function ensureDomainRepo(owner: string, repo: string, domain: string) {
  const exists = await gh(`/repos/${owner}/${repo}`, {}, [404]);
  if (!exists || exists.message === 'Not Found') {
    const me = await gh('/user');
    const path = me.login.toLowerCase() === owner.toLowerCase() ? '/user/repos' : `/orgs/${owner}/repos`;
    await gh(path, { method: 'POST', body: JSON.stringify({ name: repo, description: `Klicks digital card — ${domain}`, auto_init: true, private: false, has_issues: false, has_wiki: false }) });
  }
  return repo;
}
export async function enablePages(owner: string, repo: string, branch: string, domain: string) {
  await gh(`/repos/${owner}/${repo}/pages`, { method: 'POST', body: JSON.stringify({ source: { branch, path: '/' } }) }, [409, 422]);
  await gh(`/repos/${owner}/${repo}/pages`, { method: 'PUT', body: JSON.stringify({ cname: domain, source: { branch, path: '/' } }) }, [400, 422]);
}
/** Returns pending_dns | verified | https_ready | error */
export async function domainStatus(owner: string, repo: string) {
  const p = await gh(`/repos/${owner}/${repo}/pages`, {}, [404]);
  if (!p || p.message) return { status: 'error', detail: p?.message || 'Pages not enabled' };
  const cert = p.https_certificate?.state;
  if (p.https_enforced || cert === 'approved' || cert === 'issued') {
    if (!p.https_enforced) await gh(`/repos/${owner}/${repo}/pages`, { method: 'PUT', body: JSON.stringify({ https_enforced: true, cname: p.cname }) }, [400, 422]);
    return { status: 'https_ready', detail: p.html_url };
  }
  const health = await gh(`/repos/${owner}/${repo}/pages/health`, {}, [202, 400, 404, 422]);
  const ok = health?.domain?.is_valid && health?.domain?.responds_to_https !== undefined;
  return { status: ok ? 'verified' : 'pending_dns', detail: cert || p.status };
}
export async function deleteRepo(owner: string, repo: string) {
  await gh(`/repos/${owner}/${repo}`, { method: 'DELETE' }, [404]);
}
