// project-redirects-store.ts — read / write the site's redirects.
//
// Storage shape and matching rules: code/project/redirects-config.ts. Same
// posture as project-skills-store: the file rides the normal project save,
// every write bumps the project version (panels re-read), there is no backend
// call — the publish reads the file. Settings → Redirects and the plugin SDK's
// `redirects.*` both write through here, so they share one list and one set
// of rules.

import { useAtomValue } from 'jotai';
import { projectFS, projectVersionAtom } from '@/code/project/project-fs';
import { bumpProjectVersion } from '@/code/project/modify-file';
import {
  REDIRECTS_FILE_PATH, LEGACY_REDIRECTS_FILE_PATH, DEFAULT_REDIRECT_STATUS,
  parseRedirects, serializeRedirects, makeRedirectId,
  normalizeRedirectFrom, normalizeRedirectTo, validateRedirect,
  type ProjectRedirect, type RedirectDraft,
} from '@/code/project/redirects-config';
import { trace } from '@/shared/debug-trace';

function read(): ProjectRedirect[] {
  const raw = projectFS.readFile(REDIRECTS_FILE_PATH) ?? projectFS.readFile(LEGACY_REDIRECTS_FILE_PATH);
  return parseRedirects(raw);
}

function write(list: ProjectRedirect[]): void {
  projectFS.writeFile(REDIRECTS_FILE_PATH, serializeRedirects(list));
  // A plugin-written list at the old path moves on its first write.
  if (projectFS.readFile(LEGACY_REDIRECTS_FILE_PATH) !== null) projectFS.deleteFile(LEGACY_REDIRECTS_FILE_PATH);
  bumpProjectVersion();
}

/** Every redirect, in list order. */
export function listProjectRedirects(): ProjectRedirect[] {
  return read();
}

/** Re-renders with every project change — the Settings list. */
export function useProjectRedirects(): ProjectRedirect[] {
  useAtomValue(projectVersionAtom);
  return listProjectRedirects();
}

/**
 * Create a redirect, or update the one with `id`. Returns the saved redirect,
 * or why it was refused (the Settings form shows the reason).
 */
export function saveProjectRedirect(draft: RedirectDraft, id?: string): ProjectRedirect | { error: string } {
  const list = read();
  const existing = id ? list.find((r) => r.id === id) : undefined;
  const from = normalizeRedirectFrom(draft.from);
  const to = normalizeRedirectTo(draft.to);
  const status = draft.status ?? existing?.status ?? DEFAULT_REDIRECT_STATUS;
  const others = list.filter((r) => r.id !== existing?.id);
  const error = validateRedirect({ from, to, status }, others);
  if (error) return { error };

  const saved: ProjectRedirect = {
    id: existing?.id ?? makeRedirectId(),
    from,
    to,
    status,
    expandToAllLocales: existing?.expandToAllLocales ?? false,
  };
  write(existing ? list.map((r) => (r.id === existing.id ? saved : r)) : [...list, saved]);
  trace.action('project-redirects:save', { id: saved.id, created: !existing, status, external: /^https?:/i.test(to) });
  return saved;
}

export function deleteProjectRedirects(ids: string[]): number {
  const drop = new Set(ids);
  const list = read();
  const kept = list.filter((r) => !drop.has(r.id));
  if (kept.length === list.length) return 0;
  write(kept);
  trace.action('project-redirects:delete', { count: list.length - kept.length });
  return list.length - kept.length;
}

/** Reorder by id; ids not named keep their place after the named ones. */
export function setProjectRedirectOrder(ids: string[]): void {
  const order = new Map(ids.map((id, i) => [id, i]));
  const list = read();
  const sorted = [...list].sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  write(sorted);
  trace.action('project-redirects:order', { count: ids.length });
}
