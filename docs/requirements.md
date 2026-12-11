# WIC-001 requirements

- Preserve the existing React demo in an npm workspaces monorepo with a Fastify backend and shared schemas.
- Use strict TypeScript, ESLint, Prettier, Vitest and Playwright with commands at the workspace root.
- Serve a same-origin health endpoint via Vite in development and Caddy in production.
- Provide development and production Compose definitions, PostgreSQL persistence, container checks, validated backend configuration and an environment template.
- Use Caddy for public HTTPS on the production VPS. Keep backend and database ports unpublished.
- Verify reproducible installs, code quality, tests and production builds in CI.
- Preserve the existing synthetic demo as a migration artifact.
- Prepare container image targets for GHCR. Image publishing and remote deployment are separate work.

## WIC-002 and WIC-003 requirements

- Add an initial PostgreSQL migration with event membership and assignment constraints.
- Provide backend services for event and participant management, invitation creation and rotation, drawing, revealing, progress and closure.
- Draw uniformly from derangements using cryptographic randomness and commit the draw as one transaction.
- Store invitation token hashes and preserve the first reveal timestamp on repeated access.
- Verify draw invariants with unit tests and lifecycle, concurrency, rollback and relational constraints with an isolated PostgreSQL integration suite.
- The final frontend and deployment remain future work.

## WIC-004 requirements

- Expose self-only participant identity, aggregate progress and idempotent reveal using invitation bearer tokens.
- Expose event administration to one password-authenticated administrator using expiring PostgreSQL sessions, origin checks on writes and rate limits.
- Use shared Zod contracts, reject malformed requests, and return structured errors with safe messages.
- Limit request size, disable cross-origin sharing, and exclude credentials, token hashes and assignment mappings from management responses and logs.
