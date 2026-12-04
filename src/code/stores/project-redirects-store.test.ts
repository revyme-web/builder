// Saving, editing, refusing and deleting redirects — the rules Settings →
// Redirects and the plugin SDK's redirects.* share.
import { describe, it, expect, beforeEach } from 'vitest';
import { resetProjectFS, projectFS } from '@/code/project/project-fs';
import {
  saveProjectRedirect, listProjectRedirects, deleteProjectRedirects, setProjectRedirectOrder,
} from './project-redirects-store';
import { REDIRECTS_FILE_PATH, LEGACY_REDIRECTS_FILE_PATH } from '@/code/project/redirects-config';
import { redirectsHandlers } from '@/plugins/sdk-impl/redirects';

beforeEach(() => { resetProjectFS(new Map([['app/page.tsx', 'export default function Page() { return null; }']])); });

describe('project redirects store', () => {
  it('creates normalized, then edits in place keeping the id', () => {
    const a = saveProjectRedirect({ from: 'old-page/', to: '/new-page' });
    if ('error' in a) throw new Error(a.error);
    expect(a).toMatchObject({ from: '/old-page', to: '/new-page', status: 301 });
    const b = saveProjectRedirect({ from: '/old-page', to: 'https://example.com', status: 302 }, a.id);
    expect(b).toMatchObject({ id: a.id, to: 'https://example.com', status: 302 });
    expect(listProjectRedirects()).toHaveLength(1);
    expect(JSON.parse(projectFS.readFile(REDIRECTS_FILE_PATH)!)).toHaveLength(1);
  });

  it('an edit keeps its own from without tripping the duplicate check', () => {
    const a = saveProjectRedirect({ from: '/a', to: '/b' });
    if ('error' in a) throw new Error(a.error);
    expect('error' in saveProjectRedirect({ from: '/a', to: '/c' }, a.id)).toBe(false);
  });

  it('refuses a duplicate and a loop, and writes nothing', () => {
    saveProjectRedirect({ from: '/a', to: '/b' });
    expect(saveProjectRedirect({ from: '/A/', to: '/c' })).toEqual({ error: 'There’s already a redirect from /a.' });
    expect('error' in saveProjectRedirect({ from: '/b', to: '/a' })).toBe(true);
    expect(listProjectRedirects()).toHaveLength(1);
  });

  it('deletes and reorders', () => {
    const ids = ['/a', '/b', '/c'].map((from) => {
      const out = saveProjectRedirect({ from, to: '/home' });
      if ('error' in out) throw new Error(out.error);
      return out.id;
    });
    setProjectRedirectOrder([ids[2], ids[0]]);
    expect(listProjectRedirects().map((r) => r.from)).toEqual(['/c', '/a', '/b']);
    expect(deleteProjectRedirects([ids[0]])).toBe(1);
    expect(deleteProjectRedirects(['nope'])).toBe(0);
    expect(listProjectRedirects().map((r) => r.from)).toEqual(['/c', '/b']);
  });

  it('reads a list the plugin SDK wrote at the old path, and moves it on the next write', () => {
    projectFS.writeFile(LEGACY_REDIRECTS_FILE_PATH, JSON.stringify([{ id: 'x', from: '/x', to: '/y', expandToAllLocales: false }]));
    expect(listProjectRedirects().map((r) => r.from)).toEqual(['/x']);
    saveProjectRedirect({ from: '/z', to: '/y' });
    expect(projectFS.readFile(LEGACY_REDIRECTS_FILE_PATH)).toBeNull();
    expect(listProjectRedirects().map((r) => r.from)).toEqual(['/x', '/z']);
  });
});

describe('plugin SDK redirects.*', () => {
  it('adds through the same rules, and rejects with the reason', async () => {
    const ids = await redirectsHandlers['redirects.add']({ redirects: [{ from: '/p', to: '/q', expandToAllLocales: false }] }, {} as never);
    expect(ids).toHaveLength(1);
    await expect(redirectsHandlers['redirects.add']({ redirects: [{ from: '/p', to: '/r' }] }, {} as never)).rejects.toThrow(/already a redirect/);
    expect(await redirectsHandlers['redirects.list']({}, {} as never)).toHaveLength(1);
    await redirectsHandlers['redirects.remove']({ redirectIds: ids }, {} as never);
    expect(listProjectRedirects()).toEqual([]);
  });
});
