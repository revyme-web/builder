// plugins/sdk-impl/redirects.ts — redirects.* namespace.
//
// Site-wide URL redirects — the same list as Settings → Redirects, stored in
// `_meta/redirects.json` (code/project/redirects-config.ts). The publish turns
// it into `/_revyme/redirects.json`, and the site's Worker answers a matching
// path with a 301/302 before any page renders.
//
// A plugin's redirect goes through the same checks as one typed in Settings;
// `add` rejects the first one that fails, with the reason.

import type { Redirect } from '@revyme/plugin-sdk';
import type { RpcHandler } from '../plugin-types';
import {
  listProjectRedirects, saveProjectRedirect, deleteProjectRedirects, setProjectRedirectOrder,
} from '@/code/stores/project-redirects-store';

export const redirectsHandlers: Record<string, RpcHandler> = {
  'redirects.list': async (): Promise<Redirect[]> => listProjectRedirects(),

  'redirects.add': async (params): Promise<string[]> => {
    const p = params as { redirects?: unknown };
    if (!Array.isArray(p?.redirects)) throw new Error('redirects.add: redirects[] required');
    const ids: string[] = [];
    for (const r of p.redirects) {
      if (!r || typeof r !== 'object') continue;
      const rr = r as { from?: unknown; to?: unknown; status?: unknown };
      if (typeof rr.from !== 'string' || typeof rr.to !== 'string') continue;
      const out = saveProjectRedirect({ from: rr.from, to: rr.to, status: rr.status === 302 ? 302 : undefined });
      if ('error' in out) throw new Error(`redirects.add: ${rr.from} → ${rr.to}: ${out.error}`);
      ids.push(out.id);
    }
    return ids;
  },

  'redirects.remove': async (params): Promise<void> => {
    const p = params as { redirectIds?: unknown };
    if (!Array.isArray(p?.redirectIds)) throw new Error('redirects.remove: redirectIds[] required');
    deleteProjectRedirects(p.redirectIds as string[]);
  },

  'redirects.setOrder': async (params): Promise<void> => {
    const p = params as { redirectIds?: unknown };
    if (!Array.isArray(p?.redirectIds)) throw new Error('redirects.setOrder: redirectIds[] required');
    setProjectRedirectOrder(p.redirectIds as string[]);
  },
};
