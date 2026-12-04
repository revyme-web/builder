// Settings → Redirects: add one (page chip fills "To"), a refused one says
// why, the type switch, the "hides a page" warning, edit, delete.
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { getDefaultStore } from 'jotai';
import RedirectsSection from './RedirectsSection';
import { resetProjectFS, projectVersionAtom } from '@/code/project/project-fs';
import { setBumpVersion } from '@/code/project/modify-file';
import { listProjectRedirects } from '@/code/stores/project-redirects-store';
import { settingsOverlayOpenAtom } from '@/code/stores/website-settings-store';

const store = getDefaultStore();
setBumpVersion(() => store.set(projectVersionAtom, (v) => v + 1));
beforeEach(() => {
  cleanup();
  resetProjectFS(new Map([
    ['app/page.client.tsx', 'x'],
    ['app/(Body)/about/page.client.tsx', 'x'],
    ['app/blog/[slug]/page.client.tsx', 'x'],
  ]));
  act(() => { store.set(settingsOverlayOpenAtom, true); });
});

const editor = () => screen.getByTestId('redirect-editor');
const type = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });

describe('RedirectsSection', () => {
  it('adds a redirect; a page chip fills "To"; CMS detail routes are not offered', () => {
    render(<RedirectsSection />);
    expect(screen.getByText('No redirects yet.')).toBeTruthy();
    fireEvent.click(screen.getByText('New redirect'));
    type('redirect-from', 'old-about/');
    const chips = [...editor().querySelectorAll('button')].map((b) => b.textContent);
    expect(chips).toContain('/about');
    expect(chips.some((c) => c?.includes('['))).toBe(false);
    fireEvent.click([...editor().querySelectorAll('button')].find((b) => b.textContent === '/about')!);
    expect((screen.getByTestId('redirect-to') as HTMLInputElement).value).toBe('/about');
    fireEvent.click(screen.getByText('Save'));
    expect(listProjectRedirects()).toMatchObject([{ from: '/old-about', to: '/about', status: 301 }]);
    const row = screen.getByTestId('redirects-list').querySelector('[data-from="/old-about"]')!;
    expect(row.textContent).toContain('/about');
    expect(row.textContent).toContain('301');
  });

  it('a refused redirect says why and saves nothing', () => {
    render(<RedirectsSection />);
    fireEvent.click(screen.getByText('New redirect'));
    type('redirect-from', '/old');
    type('redirect-to', 'example.com');
    fireEvent.click(screen.getByText('Save'));
    expect(screen.getByTestId('redirect-editor-error').textContent).toMatch(/Start the new address/);
    expect(listProjectRedirects()).toEqual([]);
  });

  it('warns when the old address is a page, and saves a temporary one', () => {
    render(<RedirectsSection />);
    fireEvent.click(screen.getByText('New redirect'));
    type('redirect-from', '/About');
    expect(screen.getByTestId('redirect-shadow-warning').textContent).toContain('/about');
    type('redirect-to', 'https://example.com/about');
    fireEvent.click(screen.getByTestId('redirect-status-302'));
    fireEvent.click(screen.getByText('Save'));
    expect(listProjectRedirects()).toMatchObject([{ from: '/About', to: 'https://example.com/about', status: 302 }]);
  });

  it('edits in place and deletes after confirming', () => {
    render(<RedirectsSection />);
    fireEvent.click(screen.getByText('New redirect'));
    type('redirect-from', '/a');
    type('redirect-to', '/b');
    fireEvent.click(screen.getByText('Save'));
    const id = listProjectRedirects()[0].id;

    fireEvent.click(screen.getByText('Edit'));
    expect((screen.getByTestId('redirect-from') as HTMLInputElement).value).toBe('/a');
    type('redirect-to', '/c');
    fireEvent.click(screen.getByText('Save'));
    expect(listProjectRedirects()).toMatchObject([{ id, from: '/a', to: '/c' }]);

    fireEvent.click(screen.getByText('Delete'));
    const deletes = screen.getAllByText('Delete');
    fireEvent.click(deletes[deletes.length - 1]);
    expect(listProjectRedirects()).toEqual([]);
    expect(screen.getByText('No redirects yet.')).toBeTruthy();
  });
});
