# Friedlwichteln contributor guide

- Keep browser code in `apps/frontend`. Put API endpoints, configuration and persistence in `apps/backend`. The browser uses relative `/api` URLs and never imports backend code.
- Put transport schemas and their inferred types in `packages/shared`. Keep this package independent of React, Fastify, environment variables and database access.
- Keep Caddy routing in `infrastructure/caddy`, browser tests in `tests/e2e` and operational decisions in `docs`.
- Use strict TypeScript with explicit types at API boundaries. Keep React components functional, styles in SCSS and runtime validation at trust boundaries. Follow ESLint and Prettier. Use root workspace scripts and commit the root lockfile with dependency changes.
- Keep secrets out of Git, logs and frontend assets. Use synthetic fixtures only. Keep database and application ports private in production. Prefer unprivileged containers. Treat any future participant data, invitations and assignments as private.
- Test API routes with Fastify injection and browser integration with Playwright. Add regression coverage when behavior changes. For infrastructure changes, validate Compose and exercise affected containers where a Docker Engine is available.
- Work is done when acceptance criteria and applicable lint, format, type, test and build checks pass, deployment documentation matches the changes and any unverified checks are identified.

# Git and Change Management

- Keep changes strictly scoped to the assigned work package.

- Inspect the Git working tree before making changes.

- Never overwrite or revert unrelated user changes.

- Run all relevant verification commands before handing over the implementation.

- Report modified files, test results and known limitations.

- Propose a Conventional Commit message referencing the work package.

- Do not commit or push without explicit user approval.

- Never commit secrets, credentials or generated artifacts.

- Each accepted work package must be committed and pushed before starting the next one.

- Failed CI checks must be investigated before proceeding.

Use process-scoped variables and isolated ports, databases and volumes for test runs. Preserve existing local environment files. Keep dumps, backup archives, generated photos and browser artifacts out of Git and Docker build contexts.
