# Architecture

| Path                   | Responsibility                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `apps/frontend`        | DOS startup, retro desktop, Wichteln.exe, Web Audio and the participant API client |
| `apps/backend`         | Fastify application, environment validation and Prisma schema                      |
| `packages/shared`      | Zod health response schema and inferred TypeScript type                            |
| `infrastructure/caddy` | HTTPS, static frontend files and forwarding of `/api`                              |
| `tests/e2e`            | Mobile Chromium test for the browser-to-API path                                   |

The frontend uses relative API URLs. Vite proxies `/api` to Fastify on port 3001 during development. In production Caddy serves the compiled Vite assets and passes the original `/api` path to Fastify. `GET /api/health` returns `{"status":"ok"}` as a process liveness check. Compose checks PostgreSQL separately using `pg_isready`. Production also checks the backend through `/api/ready`. The VPS pulls release digests for the serving backend, gateway and one-shot Prisma migration image. The migration service starts only when explicitly invoked and connects through the internal database network.

Fastify verifies PostgreSQL connectivity and the application schema before listening. Compose uses the separate readiness endpoint, which probes the live connection and coalesces overlapping checks. The explicitly isolated test process can expose liveness without a database. Route handlers validate inputs and serialize allowlisted response fields with shared Zod contracts. The event service owns authorization-by-invitation, event lifecycle and reveal persistence. See the [API reference](api.md).

The shared workspace emits JavaScript and declaration files consumed by the application workspaces. Root scripts compile it before starting or verifying the applications.

The `/admin` path loads Wichtelverwaltung.exe independently of the participant boot sequence. It uses the same retro styling, a typed administrator client and the current session cookie. Event details expose photograph availability and first-reveal timestamps without selecting assignments. The interface refreshes backend state after mutations.

The browser reads and removes the invitation fragment, then retains the token in tab-scoped session storage. Boot separates decorative terminal output from the actual identity request. After login, the desktop owns the window and reveal state. Polling stops when the document is hidden or the invitation becomes unavailable.

The retro components share SCSS tokens and bevel mixins. The gift, tree and fallback avatar are original SVG pixel art, and typography uses local system fonts. The soundtrack is an original two-voice Web Audio arrangement of the chorus of James Lord Pierpont’s 1857 public-domain composition. See [the original sheet music](https://www.loc.gov/item/2023812429/).

Photographs live as private WebP files. PostgreSQL stores the unique optional file key. Replacement writes a new file, updates the reference under the event lock, then removes the prior file. Recipient reads use the same event lock, and the browser displays the response with a temporary object URL.

Prisma models events, participants and assignments with UUID primary keys. Participant membership has a required event foreign key. Assignment foreign keys include the event ID on both sides so both people must belong to the same event. PostgreSQL enforces one assignment per giver and per recipient in each event. The initial migration adds a check against self-assignment.

The backend event service allows membership changes in `DRAFT`, creates all assignments and transitions to `DRAWN` atomically, and closes drawn events by transitioning to `CLOSED`. Invitations can be rotated in draft or drawn events. Reveals require a drawn event. Aggregate progress remains available to trusted callers after closing.

Each lifecycle-dependent service operation locks the event row in a Read Committed transaction. A draw, membership edit, token rotation, reveal or close for the same event therefore observes the prior operation's committed state. Reveals look up the token again after locking, then save the first reveal timestamp once and return the same recipient and timestamp on repeat requests.

The draw algorithm uses Fisher–Yates with Node's cryptographic `randomInt` and rejects any shuffle with a fixed point. Each shuffle is uniform, so conditioning on acceptance is uniform across all derangements, including those with several cycles. The algorithm takes participant IDs and can be tested with a supplied random-index source. See [Node.js crypto](https://nodejs.org/api/crypto.html#cryptorandomintmin-max-callback) and [PostgreSQL transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED).
