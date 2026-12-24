import { expect, it } from 'vitest';
import { nodeListener } from '../../server/node/listener';

it('binds Node to loopback and accepts only expected local hosts and origins by default', () => {
  const local = nodeListener(8787);
  expect(local.host).toBe('127.0.0.1');
  expect(local.accepts({ host: 'localhost:8787' })).toBe(true);
  expect(local.accepts({ host: '127.0.0.1:8787', origin: 'http://127.0.0.1:8787' })).toBe(true);
  expect(local.accepts({ host: 'localhost:8787', origin: 'https://localhost:8787' })).toBe(false);
  expect(local.accepts({ host: 'room.example.test:8787' })).toBe(false);
});

it('keeps the upstream on loopback when a TLS proxy serves a LAN hostname', () => {
  const proxy = nodeListener(8787, 'https://room.example.test:8443', 'https://lobby.example.test');
  const host = 'room.example.test:8443';
  expect(proxy.host).toBe('127.0.0.1');
  expect(proxy.accepts({ host, origin: 'https://room.example.test:8443' })).toBe(true);
  expect(proxy.accepts({ host, origin: 'https://lobby.example.test' })).toBe(true);
  expect(proxy.accepts({ host, origin: 'http://room.example.test:8443', 'x-forwarded-proto': 'https' })).toBe(false);
  expect(proxy.accepts({ host: 'localhost:8787', 'x-forwarded-host': host })).toBe(false);
  expect(() => nodeListener(8787, 'http://room.example.test')).toThrow();
  expect(() => nodeListener(8787, 'https://room.example.test', 'http://localhost:8787')).toThrow();
});
