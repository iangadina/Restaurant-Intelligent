import { describe, expect, it } from 'vitest';
import { extractEmailsFromHtml } from '../src/services/researchService';

describe('contact email extraction', () => {
  it('finds mailto links and plain addresses', () => {
    const found = extractEmailsFromHtml(
      `
        <a href="mailto:info@starlight.co.ke?subject=Booking">Email us</a>
        <p>Reservations: reservations@starlight.co.ke</p>
      `,
      'https://www.starlight.co.ke/contact',
      'Contact',
    );

    expect(found.map((item) => item.email).sort()).toEqual([
      'info@starlight.co.ke',
      'reservations@starlight.co.ke',
    ]);
    expect(found.every((item) => item.confidence === 'high')).toBe(true);
    expect(found.every((item) => item.sourceUrl.includes('starlight'))).toBe(true);
  });

  it('deduplicates addresses and ignores noisy or example values', () => {
    const found = extractEmailsFromHtml(
      `
        <a href="mailto:hello@venue.co.ke">hello</a>
        <img src="logo@2x.png">
        <a href="mailto:test@example.com">test</a>
        <script>window.__id = "abc123@sentry.io"</script>
        <p>HELLO@VENUE.CO.KE</p>
      `,
      'https://venue.co.ke',
    );

    expect(found).toHaveLength(1);
    expect(found[0].email).toBe('hello@venue.co.ke');
    expect(found[0].confidence).toBe('high');
  });

  it('marks off-domain addresses as medium confidence', () => {
    const found = extractEmailsFromHtml(
      '<p>owner@gmail.com</p>',
      'https://venue.co.ke/contact',
    );

    expect(found[0]).toMatchObject({ email: 'owner@gmail.com', confidence: 'medium' });
  });

  it('decodes percent-encoded mailto addresses', () => {
    const found = extractEmailsFromHtml(
      '<a href="mailto:bookings%40venue.co.ke">Book</a>',
      'https://venue.co.ke',
    );

    expect(found[0].email).toBe('bookings@venue.co.ke');
  });
});
