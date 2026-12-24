import type { IncomingHttpHeaders } from 'node:http';

export const LOOPBACK = '127.0.0.1';

function origin(value: string): URL {
  const url = new URL(value);
  if (value !== url.origin && value !== `${url.origin}/`) {
    throw new Error('Configure a complete origin with no path, credentials, query or fragment.');
  }
  if (url.protocol !== 'https:' && (url.protocol !== 'http:' || !['localhost', LOOPBACK].includes(url.hostname))) {
    throw new Error('HTTP is only supported on loopback. Use an HTTPS origin for network play.');
  }
  return url;
}

/** The standalone listener serves local clients or a same-machine TLS proxy. */
export function nodeListener(port: number, publicUrl?: string, allowedOrigins = '') {
  const site = origin(publicUrl ?? `http://localhost:${port}`);
  const hosts = new Set([site.host]);
  const origins = new Set([site.origin]);
  if (publicUrl === undefined) {
    const local = new URL(`http://${LOOPBACK}:${port}`);
    hosts.add(local.host);
    origins.add(local.origin);
  }
  for (const value of allowedOrigins.split(',').map((value) => value.trim()).filter(Boolean)) {
    const allowed = origin(value);
    if (site.protocol === 'https:' && allowed.protocol !== 'https:') {
      throw new Error('An HTTPS PUBLIC_URL requires HTTPS entries in ALLOWED_ORIGINS.');
    }
    origins.add(allowed.origin);
  }
  return {
    host: LOOPBACK,
    publicUrl: site.origin,
    accepts(headers: IncomingHttpHeaders) {
      return !!headers.host && hosts.has(headers.host.toLowerCase()) &&
        (headers.origin === undefined || (typeof headers.origin === 'string' && origins.has(headers.origin)));
    },
  };
}
