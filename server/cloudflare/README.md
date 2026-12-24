# The Cloudflare adapter

This folder runs the same room core (`server/room`) and API (`server/http`) on Cloudflare:

- `room-do.ts`: `RoomDO`, one Durable Object per room code (`idFromName(code)`). It implements
  `RoomRuntime` over `ctx.storage.sql`, accepts sockets with `ctx.acceptWebSocket` (hibernatable;
  never `ws.accept`), answers the heartbeat with `setWebSocketAutoResponse('{"t":"ping"}' →
  '{"t":"pong"}')`, keeps per-socket data in attachments, and uses the single storage alarm.
- `worker.ts`: the Worker. `/api/rooms/:code/ws` goes to the room's object (after the origin
  check); the rest of `/api` goes to `server/http/router.ts` with D1 as the service database and
  R2 as the blob store (a D1 table when no bucket is bound); the game's own links (`/r/CODE`,
  `/w/CODE`, `/replay/ID`...) get the page; everything else is the static assets.
- `adapter.ts`: D1, R2 and the Durable Object namespace under the ports' interfaces.
- `types.ts`: the few Workers types used (no dependency on `@cloudflare/workers-types`).

The repository's `wrangler.toml` is a template. Its account and database fields require values from
the deployment environment. In short:

- the Worker's `main` is `worker.ts`, with `web_socket_compression` on and no `placement.region`
  (it strips permessage-deflate);
- the static assets in `dist/`, with `run_worker_first` naming the paths the Worker takes (`/api`,
  `/og`, the game's links, and the site's own cards and clip, which it passes on to `src/worker`)
  and a 404 page for any missing file;
- routes for the environment's own domains, with optional `REDIRECT_HOSTS` for its former domains;
- `ROOMS`, the `RoomDO` class as a SQLite Durable Object (migration `v1`);
- `DB`, the environment's D1 database;
- no R2 bucket bound, so replays and maps go in a D1 table (`D1Blobs` in `adapter.ts`). To use R2,
  create an environment-specific bucket and bind it as `BLOBS` (the
  commented lines in `wrangler.toml`);
- a cron every 5 minutes for the Web Push notes held through quiet hours (the Worker's
  `scheduled()`);
- `PUBLIC_URL` (the passkeys' RP id is its host), `REDIRECT_HOSTS` and `VAPID_SUBJECT` as vars.

Secrets go in with `wrangler secret put NAME`, never the file: `TOKEN_SECRET` (32+ random bytes as
hex; it signs guest tokens and seat hand-offs) and `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`, plus the
keys of whichever off-until-keyed features are wanted ([docs/online/README.md](../../docs/online/README.md) lists them).

The Worker's bundle is built by wrangler, not Vite, so `__BUILD__` isn't defined there and
`/api/config` reports the build as `dev`. The client's own chunk carries the real build id.

The service bootstrap creates missing tables and indexes on first use, once per isolate. Keep any
data migration in a separate reviewed operation with a backup and a tested restore. Before deploying,
copy the template to `wrangler.local.toml` (or use a separate `wrangler.local.<environment>.toml`)
and compare the account ID, D1 name and ID, Worker and room namespace, optional R2 bucket, routes
and public URL with the approved environment inventory. Stop if any target differs or ownership
cannot be confirmed. Back up existing data and use the reviewed file explicitly with `--config`.

Not checked on the live Worker (Cloudflare doesn't document them either way):

- the 101 response carries `Sec-WebSocket-Extensions: permessage-deflate` for hibernatable sockets;
- the compressor's state survives the object hibernating;
- `ctx.id.name` is available inside the object (if not, the room reads its code from its own
  record, and the Worker passes it as `x-room-code` on every request).
