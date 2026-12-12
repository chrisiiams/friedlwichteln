# Security

- Keep deployment credentials and real participant data outside the repository. The development database password is disposable and its host port binds to loopback.
- Production publishes only Caddy ports. PostgreSQL is attached to an internal database network with Fastify. Caddy and Fastify share the edge network.
- The Fastify and Caddy containers run as unprivileged users. Caddy uses a container-scoped setting to allow its user to bind ports 80 and 443.
- Zod validates backend configuration at startup. Validation errors identify fields without printing their values. Keep the environment file readable only by the deployment operator.
- The participant endpoints authenticate with a bearer invitation token and scope each operation to that token's participant and event. Send invitations only through trusted channels and keep live credentials out of URLs, logs and telemetry.
- Invitation tokens contain 32 random bytes. The event service stores a unique SHA-256 digest and returns the plaintext token only on participant creation or explicit rotation. Keep tokens out of logs and telemetry when adding routes.
- The reveal service returns one recipient name and the original reveal timestamp. Progress returns only participant and reveal counts. Closed events reject participant access.
- Administrator passwords use scrypt with a random salt and constant-time digest comparison. Login creates a fresh session with 32 random bytes. PostgreSQL stores its SHA-256 digest, expiration and a password-hash fingerprint so a password change invalidates prior sessions. Login revokes any session presented in the old cookie. Logout deletes its session row. See [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt).
- Administrator cookies are HttpOnly and SameSite=Strict, with Secure and the `__Host-` prefix in production. Every administrator write, including login and logout, requires an exact match to the configured browser Origin. Missing and null origins are rejected. No API CORS headers are enabled. See [OWASP CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
- Fastify ignores forwarded client addresses. Rate limits use process-wide counters for login, administrator traffic and participant traffic, so changing a forwarded address cannot bypass them. Counters reset on process restart and would need to be shared before horizontal scaling.
- API responses use `Cache-Control: no-store`. Fastify disables automatic request logging and redacts credential headers and fields. Unexpected errors log only a generic message and request ID.
- Preserve and protect PostgreSQL backups and Caddy state. Define deployment database roles and migration privileges before exposing database-backed features.
- Invitation links use a fragment that the browser removes before making API requests. The participant token is retained in sessionStorage and sent only in the same-origin Authorization header. The browser clears rejected credentials and discards the authenticated view when the invitation changes. Local storage contains only the sound preference.
- Photo uploads use authenticated, Origin-checked administrator routes. Fastify limits the whole multipart request to 4 MiB plus 16 KiB, Busboy accepts one file of at most 4 MiB, and Sharp decodes only signature-matched JPEG, PNG or WebP inputs. It rejects corrupted or multi-page inputs, dimensions over 6000 pixels and images over 16 million decoded pixels. Output is a new metadata-free WebP no larger than 1280 pixels on either side. See [Sharp constructor limits](https://sharp.pixelplumbing.com/api-constructor/).
- Photo filenames are generated UUIDs. The backend derives the recipient exclusively from the authenticated giver’s assignment and serves the file only after first reveal. Photos are never public or cached. The browser revokes their object URLs when the dialog or session ends.
- At most two photo decodes run concurrently per backend process. Additional processing requests receive 503 and can be retried.
- The runtime image removes the Prisma CLI and its advisory-affected configuration dependencies after installation. Prisma generation and migrations run in build or maintenance environments. The CLI remains on Prisma 6 and uses a scoped Effect security override until a Prisma upgrade is reviewed.
- Wichtelverwaltung.exe relies on the HttpOnly session cookie. It does not store passwords or sessions in browser storage. Invitation links are held only in the open result dialog and are discarded on dismissal, event change, reload or logout.
- Administrator event details expose photo availability and reveal timestamps. Photo previews use a local object URL before upload and revoke it when the preview changes or closes. There is no administrator photo download endpoint.

## WIC-008 review

The application administrator API returns participant and event management data, reveal timestamps and aggregate counts. No administrator endpoint returns giver-to-recipient mappings. Infrastructure operators with direct database access can inspect stored assignments and must be treated as trusted.

Participant own-photo access is available with a valid invitation. Recipient-photo access requires a recorded reveal and resolves the recipient from the assignment. Both use a token-scoped event transaction and private delivery. A closed event or rotated invitation denies subsequent requests. Tests verify both photo boundaries, event lifecycle, retries and stable reveal timestamps.

Event row locks serialize membership changes, draws, reveals, token rotation and photo operations within the event. PostgreSQL constraints enforce unique givers and recipients, prevent self-assignment and prevent cross-event references. A process crash between database and filesystem operations can leave an orphaned photo. Review files against database references during maintenance.

The review also covered Zod validation, parameterized Prisma operations, React text rendering, invitation fragments, cookie and Origin handling, generic error logging, image decode bounds, Docker network isolation and volume permissions. WIC-008 excluded nested local env files from the Docker context and separated database readiness from liveness. Remaining operational considerations include shared process rate limits, credential handling on operator machines and sensitive backups.

## Dependency audit

Full and production-only npm audits each reported three high entries for one underlying advisory, [GHSA-ggr8-5vv4-36mx / CVE-2026-40345](https://github.com/advisories/GHSA-ggr8-5vv4-36mx). The affected package is `deepmerge-ts@7.1.5`, reached through `prisma@6.19.3 → @prisma/config@6.19.3`. Both parents are reported as affected. The production-only npm tree retains the path through the optional Prisma Client peer. Recursive merging of attacker-controlled input can exhaust the stack. Requests do not invoke the Prisma CLI configuration loader. Restrict CI and migration tooling to trusted configuration.

The Linux serving image was inspected and contains Prisma Client without `prisma`, `@prisma/config` or `deepmerge-ts`. Version 8 fixes the underlying package, but Prisma 6.19.3 pins the dependency. Keep the CLI outside the serving image and review a supported Prisma major upgrade separately. The pre-existing scoped Effect override resolves to 3.22.6.

Updating Vitest to 4.1.12 cleared the Vitest and Tinypool findings in the full audit. The original findings were [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9), [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8), [GHSA-5gmw-xhrv-c9v3](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3) and [GHSA-85c8-ppgw-ccpr](https://github.com/advisories/GHSA-85c8-ppgw-ccpr).

## Release and migration trust

The WIC-009A migration image contains the advisory-affected Prisma configuration chain. It runs only when explicitly invoked, as the Node user, with access to the private database network and no published ports. The recursive merge advisory requires attacker-controlled configuration input. Production migrations use the trusted image and migration files from a CI-verified main-branch commit. Keep the migration image out of persistent serving workloads.

The deployment workflow validates the release artifact and uses a pinned SSH host key. The dedicated key invokes one root-owned wrapper through a zero-argument sudo rule. The wrapper validates image digest references and OCI labels. Protect repository write access, package publishing permissions and the automation key as privileged deployment capabilities. VPS operators retain responsibility for schema compatibility and manual recovery.
