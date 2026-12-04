// The redirect rules Settings → Redirects and the plugin SDK share: what a
// typed address becomes, what the server compares, and what is refused.
import { describe, it, expect } from 'vitest';
import {
  parseRedirects, normalizeRedirectFrom, redirectMatchKey, validateRedirect, findShadowedPage,
  type ProjectRedirect,
} from './redirects-config';

const r = (from: string, to: string, id = from): ProjectRedirect => ({ id, from, to, status: 301, expandToAllLocales: false });

describe('normalizeRedirectFrom', () => {
  it('adds the leading slash and drops trailing ones', () => {
    expect(normalizeRedirectFrom(' old-page/ ')).toBe('/old-page');
    expect(normalizeRedirectFrom('/blog/post//')).toBe('/blog/post');
    expect(normalizeRedirectFrom('/')).toBe('/');
    expect(normalizeRedirectFrom('   ')).toBe('');
  });

  it('takes the path out of a pasted full URL', () => {
    expect(normalizeRedirectFrom('https://old-site.com/blog/post/')).toBe('/blog/post');
    expect(normalizeRedirectFrom('http://old-site.com/a?x=1')).toBe('/a?x=1');
  });
});

describe('redirectMatchKey', () => {
  it('ignores case, a trailing slash and percent-encoding', () => {
    expect(redirectMatchKey('/About/')).toBe('/about');
    expect(redirectMatchKey('/%C3%BCber')).toBe(redirectMatchKey('/über'));
    expect(redirectMatchKey('/')).toBe('/');
    expect(redirectMatchKey('/bad%E0%A4%A')).toBe('/bad%e0%a4%a');
  });
});

describe('validateRedirect', () => {
  it('accepts an on-site and an external destination', () => {
    expect(validateRedirect({ from: '/old', to: '/new' }, [])).toBeNull();
    expect(validateRedirect({ from: '/old', to: 'https://example.com/x?y=1' }, [])).toBeNull();
    expect(validateRedirect({ from: '/', to: '/en' }, [])).toBeNull();
  });

  it('refuses empty, spaced, query and reserved old addresses', () => {
    expect(validateRedirect({ from: '', to: '/new' }, [])).toMatch(/old address/);
    expect(validateRedirect({ from: '/old page', to: '/new' }, [])).toMatch(/spaces/);
    expect(validateRedirect({ from: '/old?id=3', to: '/new' }, [])).toMatch(/after \?/);
    expect(validateRedirect({ from: '/_revyme/ab.json', to: '/new' }, [])).toMatch(/Revyme itself/);
    expect(validateRedirect({ from: '/_next', to: '/new' }, [])).toMatch(/Revyme itself/);
    expect(validateRedirect({ from: '/_nextpage', to: '/new' }, [])).toBeNull();
  });

  it('refuses a destination that is neither a path nor a web address', () => {
    expect(validateRedirect({ from: '/old', to: '' }, [])).toMatch(/where it should go/);
    expect(validateRedirect({ from: '/old', to: 'example.com/x' }, [])).toMatch(/Start the new address/);
    expect(validateRedirect({ from: '/old', to: '//evil.com' }, [])).toMatch(/Start the new address/);
    expect(validateRedirect({ from: '/old', to: 'https://' }, [])).toMatch(/valid web address/);
  });

  it('refuses a redirect to itself, a duplicate, and a loop', () => {
    expect(validateRedirect({ from: '/old', to: '/OLD/?x=1' }, [])).toMatch(/itself/);
    expect(validateRedirect({ from: '/Old/', to: '/new' }, [r('/old', '/x')])).toMatch(/already a redirect from \/old/);
    expect(validateRedirect({ from: '/b', to: '/a' }, [r('/a', '/b')])).toBe('This would loop: /b → /a → /b.');
    expect(validateRedirect({ from: '/c', to: '/a' }, [r('/a', '/b'), r('/b', '/c')])).toMatch(/loop/);
    // A chain that ends somewhere else is fine.
    expect(validateRedirect({ from: '/c', to: '/a' }, [r('/a', '/b'), r('/b', '/d')])).toBeNull();
    // An external hop ends the chain.
    expect(validateRedirect({ from: '/b', to: '/a' }, [r('/a', 'https://x.com/b')])).toBeNull();
  });
});

describe('parseRedirects', () => {
  it('reads the plugin SDK shape, defaults the type, and survives junk', () => {
    const list = parseRedirects(JSON.stringify([
      { id: 'a', from: '/a', to: '/b', expandToAllLocales: false },
      { id: 'b', from: '/c', to: '/d', status: 302, expandToAllLocales: true },
      { from: 1, to: '/x' },
      null,
    ]));
    expect(list).toEqual([
      { id: 'a', from: '/a', to: '/b', status: 301, expandToAllLocales: false },
      { id: 'b', from: '/c', to: '/d', status: 302, expandToAllLocales: true },
    ]);
    expect(parseRedirects('{nope')).toEqual([]);
    expect(parseRedirects('{"a":1}')).toEqual([]);
    expect(parseRedirects(null)).toEqual([]);
  });
});

describe('findShadowedPage', () => {
  it('finds the page a redirect would hide', () => {
    expect(findShadowedPage('/About/', ['/', '/about'])).toBe('/about');
    expect(findShadowedPage('/', ['/', '/about'])).toBe('/');
    expect(findShadowedPage('/old', ['/', '/about'])).toBeNull();
  });
});
