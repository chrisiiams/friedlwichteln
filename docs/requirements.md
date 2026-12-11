# WIC-001 requirements

- Preserve the existing React demo in an npm workspaces monorepo with a Fastify backend and shared schemas.
- Use strict TypeScript, ESLint, Prettier, Vitest and Playwright with commands at the workspace root.
- Serve a same-origin health endpoint via Vite in development and Caddy in production.
- Provide development and production Compose definitions, PostgreSQL persistence, container checks, validated backend configuration and an environment template.
- Use Caddy for public HTTPS on the production VPS. Keep backend and database ports unpublished.
- Verify reproducible installs, code quality, tests and production builds in CI.
- Preserve the existing synthetic demo as a migration artifact. Implement actual participant management, invitations, drawing and final UI in later work.
- Prepare container image targets for GHCR. Image publishing and remote deployment are separate work.
