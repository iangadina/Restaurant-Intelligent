import { describe, expect, it } from 'vitest';
import {
  assertPublicHttpUrl,
  decodeEntities,
  extractHtml,
  isPrivateIp,
  normalizeWebsite,
} from '../src/services/researchService';

describe('web research extraction', () => {
  const html = `<!doctype html>
    <html>
      <head>
        <title>Copper Skillet — Nairobi</title>
        <meta content="Modern Kenyan grill &amp; seasonal plates." name="description">
      </head>
      <body>
        <script>window.tracker = 'ignore me';</script>
        <style>.hero { color: red; }</style>
        <h1>Our kitchen</h1>
        <h2>Wood-fired grill</h2>
        <p>We serve modern Kenyan food with a wood-fired grill and seasonal produce from local farms.</p>
        <p>Too short.</p>
        <a href="/menu">Menu</a>
        <a href="https://instagram.com/copperskillet">Instagram</a>
        <a href="mailto:hello@example.com">Email</a>
      </body>
    </html>`;

  it('extracts title, description, headings and readable text', () => {
    const page = extractHtml(html, 'https://copperskillet.example');
    expect(page.title).toBe('Copper Skillet — Nairobi');
    expect(page.description).toBe('Modern Kenyan grill & seasonal plates.');
    expect(page.headings).toEqual(['Our kitchen', 'Wood-fired grill']);
    expect(page.text).toContain('wood-fired grill');
    expect(page.text).not.toContain('ignore me');
    expect(page.text).not.toContain('color: red');
  });

  it('resolves links and ignores non-web schemes', () => {
    const page = extractHtml(html, 'https://copperskillet.example');
    expect(page.links.map((link) => link.href)).toContain(
      'https://copperskillet.example/menu',
    );
    expect(page.links.map((link) => link.href)).toContain(
      'https://instagram.com/copperskillet',
    );
    expect(page.links.some((link) => link.href.startsWith('mailto:'))).toBe(false);
  });

  it('decodes named and numeric entities', () => {
    expect(decodeEntities('Fish &amp; chips &mdash; KES&nbsp;900 &#39;today&#39;')).toBe(
      "Fish & chips — KES 900 'today'",
    );
  });
});

describe('web research safety', () => {
  it('blocks private, loopback and link-local IP ranges', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.5.4',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '0.0.0.0',
      '100.64.0.1',
      '::1',
      'fc00::1',
      'fd12::1',
      'fe80::1',
    ]) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });

  it('allows public addresses', () => {
    expect(isPrivateIp('8.8.8.8')).toBe(false);
    expect(isPrivateIp('1.1.1.1')).toBe(false);
    expect(isPrivateIp('2001:4860:4860::8888')).toBe(false);
  });

  it('rejects unsafe URLs before fetching', async () => {
    await expect(assertPublicHttpUrl('file:///etc/passwd')).rejects.toThrow(/http and https/);
    await expect(assertPublicHttpUrl('http://localhost/admin')).rejects.toThrow(/Private or internal/);
    await expect(assertPublicHttpUrl('http://127.0.0.1:4000')).rejects.toThrow(/Private or internal/);
    await expect(assertPublicHttpUrl('https://user:pass@example.com')).rejects.toThrow(
      /credentials/,
    );
  });

  it('accepts public URLs and normalises bare domains', async () => {
    await expect(assertPublicHttpUrl('https://8.8.8.8/menu')).resolves.toBeInstanceOf(URL);
    expect(normalizeWebsite('example.com/menu')).toBe('https://example.com/menu');
    expect(normalizeWebsite('not a url')).toBeUndefined();
    expect(normalizeWebsite('ftp://example.com')).toBeUndefined();
  });
});
