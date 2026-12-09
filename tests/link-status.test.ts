import { describe, expect, it } from 'vitest';
import {
  classifyLinkStatus,
  summarizeLinkStatuses,
} from '../src/utils/link-status';

describe('link státusz osztályozás', () => {
  it('megkülönbözteti az OK, botblokk, HTTP-hiba és elérhetetlen linkeket', () => {
    expect(classifyLinkStatus(200)).toBe('ok');
    expect(classifyLinkStatus(301)).toBe('ok');
    expect(classifyLinkStatus(403)).toBe('blocked');
    expect(classifyLinkStatus(429)).toBe('blocked');
    expect(classifyLinkStatus(521)).toBe('blocked');
    expect(classifyLinkStatus(404)).toBe('failed');
    expect(classifyLinkStatus(500)).toBe('failed');
    expect(classifyLinkStatus(502)).toBe('unreachable');
    expect(classifyLinkStatus(503)).toBe('unreachable');
    expect(classifyLinkStatus(504)).toBe('unreachable');
    expect(classifyLinkStatus('ERR')).toBe('unreachable');
  });

  it('a tartós DNS-hibát hibának, a timeoutot elérhetetlennek jelöli', () => {
    expect(
      classifyLinkStatus('ERR', 'fetch failed: getaddrinfo ENOTFOUND dead.hu')
    ).toBe('failed');
    expect(
      classifyLinkStatus('ERR', 'fetch failed: Connect Timeout Error')
    ).toBe('unreachable');
  });

  it('összesíti a státuszokat', () => {
    expect(summarizeLinkStatuses([200, 301, 403, 404, 'ERR'])).toEqual({
      ok: 2,
      blocked: 1,
      failed: 1,
      unreachable: 1,
    });

    expect(
      summarizeLinkStatuses([
        { status: 200 },
        { status: 'ERR', error: 'fetch failed: Connect Timeout Error' },
        { status: 'ERR', error: 'fetch failed: ENOTFOUND' },
      ])
    ).toEqual({
      ok: 1,
      blocked: 0,
      failed: 1,
      unreachable: 1,
    });
  });
});
