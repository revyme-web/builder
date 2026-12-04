// RedirectsSection.tsx — Settings → Redirects: send visitors from an old
// address to a new one (code/project/redirects-config.ts).
//
// A list of From → To rows with the redirect type (301 permanent / 302
// temporary), edit and delete, plus a modal to add or edit one. The list is a
// project file; the published site's Worker answers a matching path with the
// redirect before any page renders — so a change goes live on the next
// publish, which the header says.

import React, { useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import Modal from '@/design-system/Modal';
import Button from '@/design-system/Button';
import { RowButton, ConfirmModal } from '@/editor/overlays/settings-shared';
import {
  useProjectRedirects, saveProjectRedirect, deleteProjectRedirects,
} from '@/code/stores/project-redirects-store';
import {
  DEFAULT_REDIRECT_STATUS, normalizeRedirectFrom, findShadowedPage,
  type ProjectRedirect, type RedirectStatus,
} from '@/code/project/redirects-config';
import { listPageFiles, getPageSlug } from '@/code/project/active-file-store';
import { projectVersionAtom } from '@/code/project/project-fs';
import { useIsViewer } from '@/code/stores/viewer-mode-store';
import { trace } from '@/shared/debug-trace';

const field = 'w-full px-2.5 py-1.5 text-xs bg-[var(--grid-line)] border border-[var(--control-border)] [--cut-border-color:var(--control-border)] hover:border-[var(--control-border-hover)] focus:border-[var(--border-focus)] focus:[--cut-border-color:var(--border-focus)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] cut-corners cut-border focus:outline-none transition-colors';

type Draft = { from: string; to: string; status: RedirectStatus };

/** The site's page addresses (`/`, `/about`) — suggestions for "To" and the
 *  "this hides a page" warning. CMS detail routes (`/blog/[slug]`) are left
 *  out: they aren't one address. */
function usePageUrls(): string[] {
  const version = useAtomValue(projectVersionAtom);
  return useMemo(() => {
    const urls = listPageFiles().map(getPageSlug).filter((u) => !u.includes('['));
    return [...new Set(urls)].sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

const STATUS_OPTIONS: Array<{ value: RedirectStatus; label: string; hint: string }> = [
  { value: 301, label: 'Permanent (301)', hint: 'The page has moved for good. Search engines move its ranking to the new address.' },
  { value: 302, label: 'Temporary (302)', hint: 'The page is away for now. Search engines keep the old address.' },
];

function RedirectEditor({ initial, id, pageUrls, onClose }: { initial: Draft; id?: string; pageUrls: string[]; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const shadowed = draft.from.trim() ? findShadowedPage(normalizeRedirectFrom(draft.from), pageUrls) : null;

  const save = () => {
    const out = saveProjectRedirect(draft, id);
    if ('error' in out) { setError(out.error); return; }
    onClose();
  };
  const set = (patch: Partial<Draft>) => { setDraft({ ...draft, ...patch }); setError(null); };

  return (
    <Modal isOpen onClose={onClose} title={id ? 'Edit redirect' : 'New redirect'} width={480}>
      <form
        className="flex flex-col gap-3 p-4"
        data-testid="redirect-editor"
        onSubmit={(e) => { e.preventDefault(); save(); }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--text-secondary)]">From — the old address on this site</span>
          <input
            className={field}
            value={draft.from}
            autoFocus
            placeholder="/old-page"
            data-testid="redirect-from"
            onChange={(e) => set({ from: e.target.value })}
          />
          {shadowed !== null && (
            <span className="text-[10px] text-[var(--text-tertiary)]" data-testid="redirect-shadow-warning">
              There’s a page at {shadowed}. Visitors will be sent on instead of seeing it.
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--text-secondary)]">To — a page on this site, or a full web address</span>
          <input
            className={field}
            value={draft.to}
            placeholder="/new-page or https://…"
            data-testid="redirect-to"
            onChange={(e) => set({ to: e.target.value })}
          />
          {pageUrls.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {pageUrls.slice(0, 16).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => set({ to: u })}
                  className={`px-1.5 h-[20px] rounded text-[10px] transition-colors ${
                    draft.to === u
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'bg-[var(--bg-hover)] hover:bg-[var(--bg-active)] text-[var(--text-secondary)]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          )}
        </label>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--text-secondary)]">Type</span>
          <div className="flex gap-1.5" role="radiogroup">
            {STATUS_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={draft.status === o.value}
                data-testid={`redirect-status-${o.value}`}
                onClick={() => set({ status: o.value })}
                className={`flex-1 h-[28px] rounded-full text-xs font-medium transition-colors ${
                  draft.status === o.value
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-hover)] hover:bg-[var(--bg-active)] text-[var(--text-primary)]'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-[var(--text-tertiary)]">
            {STATUS_OPTIONS.find((o) => o.value === draft.status)?.hint}
          </span>
        </div>
        {error && <p className="text-[11px] text-[var(--accent-danger,#dc2626)]" data-testid="redirect-editor-error">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-[var(--border-default)] pt-3">
          <Button variant="ghost" size="sm" type="button" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" type="submit" disabled={!draft.from.trim() || !draft.to.trim()}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

function RedirectRow({ redirect, readOnly, onEdit, onDelete }: { redirect: ProjectRedirect; readOnly: boolean; onEdit: () => void; onDelete: () => void }) {
  const status = redirect.status ?? DEFAULT_REDIRECT_STATUS;
  return (
    <li className="flex items-center gap-3 border-b border-[var(--border-light)] py-3 last:border-b-0" data-testid="redirect-row" data-from={redirect.from}>
      <div className="min-w-0 flex-1 flex items-center gap-2 text-sm">
        <span className="truncate text-[var(--text-primary)]" title={redirect.from}>{redirect.from}</span>
        <span className="shrink-0 text-[var(--text-tertiary)]">→</span>
        <span className="truncate text-[var(--text-secondary)]" title={redirect.to}>{redirect.to}</span>
      </div>
      <span
        className="shrink-0 text-[10px] font-medium text-[var(--text-tertiary)]"
        title={status === 301 ? 'Permanent' : 'Temporary'}
      >
        {status}
      </span>
      {!readOnly && (
        <div className="flex shrink-0 gap-1.5">
          <RowButton onClick={onEdit}>Edit</RowButton>
          <RowButton variant="danger" onClick={onDelete}>Delete</RowButton>
        </div>
      )}
    </li>
  );
}

export default function RedirectsSection() {
  const redirects = useProjectRedirects();
  const readOnly = useIsViewer();
  const pageUrls = usePageUrls();
  const [editing, setEditing] = useState<{ initial: Draft; id?: string } | null>(null);
  const [deleting, setDeleting] = useState<ProjectRedirect | null>(null);

  const startNew = () => {
    trace.action('redirects-section:new');
    setEditing({ initial: { from: '', to: '', status: DEFAULT_REDIRECT_STATUS } });
  };

  return (
    <div data-testid="redirects-section">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-light)] pb-6">
        <div className="min-w-0">
          <h3 className="mb-1 text-sm font-semibold text-[var(--text-primary)]">Redirects</h3>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Send visitors from an old address to a new one — a page you renamed, or links from your previous site.
            The server answers before any page loads, so search engines follow it too.
            Changes go live the next time you <b>publish</b>.
          </p>
        </div>
        {!readOnly && (
          <div className="flex shrink-0 gap-1.5">
            <RowButton variant="accent" onClick={startNew}>New redirect</RowButton>
          </div>
        )}
      </div>

      {redirects.length === 0 ? (
        <p className="py-6 text-sm text-[var(--text-secondary)]">No redirects yet.</p>
      ) : (
        <ul className="py-2" data-testid="redirects-list">
          {redirects.map((r) => (
            <RedirectRow
              key={r.id}
              redirect={r}
              readOnly={readOnly}
              onEdit={() => setEditing({ initial: { from: r.from, to: r.to, status: r.status ?? DEFAULT_REDIRECT_STATUS }, id: r.id })}
              onDelete={() => setDeleting(r)}
            />
          ))}
        </ul>
      )}

      {editing && <RedirectEditor initial={editing.initial} id={editing.id} pageUrls={pageUrls} onClose={() => setEditing(null)} />}
      <ConfirmModal
        isOpen={!!deleting}
        title="Delete redirect?"
        message={deleting ? `${deleting.from} will stop sending visitors to ${deleting.to} after your next publish.` : ''}
        confirmText="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => { if (deleting) deleteProjectRedirects([deleting.id]); setDeleting(null); }}
      />
    </div>
  );
}
