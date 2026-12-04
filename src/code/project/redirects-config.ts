// redirects-config.ts — the site's URL REDIRECTS, in `_meta/redirects.json`.
//
// "When someone opens /old-page, send them to /new-page" — answered by the
// published site's Worker with a real 301/302 before any page renders
// (backend services/redirects.ts + the WORKER_ENTRY in build-project.ts).
// The list is edited in Settings → Redirects and by plugins through the SDK's
// `redirects.*` namespace (plugins/sdk-impl/redirects.ts); both go through
// project-redirects-store.ts.
//
// Why a project file: the redirects ride the normal project save and the
// publish reads them from the project's files, the same as skills. `_meta/`
// is shared across branches and never ships as a file in the built site — the
// deploy turns it into `/_revyme/redirects.json` for the Worker.
//
// Matching (v1): the PATH only, exact. Case and a trailing slash don't matter
// (`/About/` matches `/about`), the visitor's query string is carried over to
// the destination unless the destination has its own. No wildcards yet.
//
// File shape: a bare JSON array — the shape the plugin SDK has always written
// (it lived at `app/_redirects.json` before this file existed, and nothing
// read it; read-through below picks an old one up).

import { trace } from '@/shared/debug-trace';

export const REDIRECTS_FILE_PATH = '_meta/redirects.json';
/** Where the plugin SDK wrote redirects before Settings → Redirects existed. */
export const LEGACY_REDIRECTS_FILE_PATH = 'app/_redirects.json';

export const MAX_REDIRECTS = 1000;
export const REDIRECT_PATH_MAX = 2000;

export type RedirectStatus = 301 | 302;
export const DEFAULT_REDIRECT_STATUS: RedirectStatus = 301;

export interface ProjectRedirect {
  id: string;
  /** Old address on this site — a path, `/old-page`. */
  from: string;
  /** New address — a path on this site (`/new-page`) or a full URL. */
  to: string;
  /** 301 permanent (default — search engines move the ranking) or 302 temporary. */
  status?: RedirectStatus;
  /** Plugin SDK field, kept for compatibility. Not applied yet. */
  expandToAllLocales: boolean;
}

/** Paths the published site needs for itself — a redirect can't take them. */
const RESERVED_PREFIXES = ['/_revyme', '/_vinext', '/_next'];

let idCounter = 0;
export function makeRedirectId(now: number = Date.now()): string {
  idCounter += 1;
  return `redir-${now.toString(36)}-${idCounter}`;
}

/** Read the file's text. Never throws: a broken file reads as no redirects. */
export function parseRedirects(raw: string | null | undefined): ProjectRedirect[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch (err) {
    trace.error('redirects-config:parse', { error: String(err) });
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: ProjectRedirect[] = [];
  for (const r of parsed) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.from !== 'string' || typeof o.to !== 'string') continue;
    out.push({
      id: typeof o.id === 'string' && o.id ? o.id : makeRedirectId(),
      from: o.from,
      to: o.to,
      status: o.status === 302 ? 302 : 301,
      expandToAllLocales: o.expandToAllLocales === true,
    });
  }
  return out;
}

export function serializeRedirects(list: ProjectRedirect[]): string {
  return JSON.stringify(list, null, 2);
}

/**
 * What the user typed in "From" → the path we store. Adds the leading slash,
 * drops trailing slashes, and takes the path out of a pasted full URL
 * (`https://old-site.com/blog/post` → `/blog/post`) — people copy old
 * addresses straight from the browser. A query/hash is kept so validation can
 * say why it doesn't belong.
 */
export function normalizeRedirectFrom(input: string): string {
  let s = input.trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      s = u.pathname + u.search + u.hash;
    } catch { /* leave as typed — validation reports it */ }
  }
  if (!s.startsWith('/')) s = '/' + s;
  while (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

/** What the user typed in "To" → the value we store (only trimmed: a path or
 *  a full URL is kept exactly as written, query and hash included). */
export function normalizeRedirectTo(input: string): string {
  return input.trim();
}

/** The form the server compares — lowercase, decoded, no trailing slash. Must
 *  match `redirectKey` in backend services/redirects.ts. */
export function redirectMatchKey(path: string): string {
  let p = path;
  try { p = decodeURI(p); } catch { /* malformed escape — compare as is */ }
  p = p.toLowerCase();
  while (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}

function isExternal(to: string): boolean {
  return /^https?:\/\//i.test(to);
}

/** The path part of an on-site destination (`/new?x=1#top` → `/new`). */
function internalPath(to: string): string {
  return to.split(/[?#]/, 1)[0] || '/';
}

export interface RedirectDraft {
  from: string;
  to: string;
  status?: RedirectStatus;
}

/**
 * Why this redirect can't be saved, or null. `others` is every OTHER redirect
 * in the list (not the one being edited) — duplicates and loops are checked
 * against them. Expects normalized `from` / `to`.
 */
export function validateRedirect(draft: RedirectDraft, others: ProjectRedirect[]): string | null {
  const { from, to } = draft;
  if (!from) return 'Enter the old address, like /old-page.';
  if (/\s/.test(from)) return 'The old address can’t contain spaces.';
  if (/[?#]/.test(from)) return 'Leave out the part after ? or # — a redirect matches the page address only.';
  if (from.length > REDIRECT_PATH_MAX) return 'The old address is too long.';
  const fromKey = redirectMatchKey(from);
  if (RESERVED_PREFIXES.some((p) => fromKey === p || fromKey.startsWith(p + '/'))) {
    return `${from} is used by Revyme itself and can’t be redirected.`;
  }

  if (!to) return 'Enter where it should go — a page like /new-page, or https://… for another website.';
  if (/\s/.test(to)) return 'The new address can’t contain spaces.';
  if (to.length > REDIRECT_PATH_MAX) return 'The new address is too long.';
  if (isExternal(to)) {
    try {
      if (!new URL(to).hostname) throw new Error('no host');
    } catch {
      return `${to} isn’t a valid web address.`;
    }
  } else if (!to.startsWith('/')) {
    return 'Start the new address with / for a page on this site, or with https:// for another website.';
  } else if (to.startsWith('//')) {
    return 'Start the new address with / for a page on this site, or with https:// for another website.';
  }

  if (!isExternal(to) && redirectMatchKey(internalPath(to)) === fromKey) {
    return 'This redirect points to itself.';
  }
  const dup = others.find((r) => redirectMatchKey(r.from) === fromKey);
  if (dup) return `There’s already a redirect from ${dup.from}.`;
  if (others.length >= MAX_REDIRECTS) return `A site holds up to ${MAX_REDIRECTS.toLocaleString()} redirects.`;

  // Loop: follow on-site destinations through the other redirects; arriving
  // back at `from` means a visitor would bounce forever.
  if (!isExternal(to)) {
    const byKey = new Map(others.map((r) => [redirectMatchKey(r.from), r]));
    const chain = [from];
    let cur = internalPath(to);
    for (let i = 0; i <= others.length; i++) {
      chain.push(cur);
      const key = redirectMatchKey(cur);
      if (key === fromKey) return `This would loop: ${chain.join(' → ')}.`;
      const next = byKey.get(key);
      if (!next || isExternal(next.to)) break;
      cur = internalPath(next.to);
    }
  }
  return null;
}

/** The on-site page at this address, if any — a redirect from it hides the page. */
export function findShadowedPage(from: string, pageUrls: string[]): string | null {
  const key = redirectMatchKey(from);
  return pageUrls.find((u) => redirectMatchKey(u) === key) ?? null;
}
