import { getTrustProxyHops } from '../app/config/trustProxy';

describe('trusted proxy configuration', () => {
  it('uses one trusted hop on Vercel even when configured as zero', () => {
    expect(
      getTrustProxyHops({ VERCEL: '1', TRUST_PROXY_HOPS: '0' }),
    ).toBe(1);
  });

  it('keeps direct non-Vercel deployments at zero hops by default', () => {
    expect(getTrustProxyHops({})).toBe(0);
  });

  it('honors a configured hop count outside Vercel', () => {
    expect(getTrustProxyHops({ TRUST_PROXY_HOPS: '2' })).toBe(2);
  });

  it('rejects invalid hop counts', () => {
    expect(() => getTrustProxyHops({ TRUST_PROXY_HOPS: '-1' })).toThrow(
      'TRUST_PROXY_HOPS must be a non-negative integer.',
    );
    expect(() => getTrustProxyHops({ TRUST_PROXY_HOPS: 'one' })).toThrow(
      'TRUST_PROXY_HOPS must be a non-negative integer.',
    );
  });
});
