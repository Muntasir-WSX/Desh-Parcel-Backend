interface ProxyEnvironment {
  VERCEL?: string;
  TRUST_PROXY_HOPS?: string;
}

export const getTrustProxyHops = (
  env: ProxyEnvironment = process.env,
): number => {
  const configuredHops = env.TRUST_PROXY_HOPS;
  const trustProxyHops =
    configuredHops === undefined
      ? env.VERCEL
        ? 1
        : 0
      : Number(configuredHops);

  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
  }

  return env.VERCEL && trustProxyHops === 0 ? 1 : trustProxyHops;
};
