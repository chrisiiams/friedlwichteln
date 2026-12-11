# Security

- Keep deployment credentials and real participant data outside the repository. The development database password is disposable and its host port binds to loopback.
- Production publishes only Caddy ports. PostgreSQL is attached to an internal database network with Fastify. Caddy and Fastify share the edge network.
- The Fastify and Caddy containers run as unprivileged users. Caddy uses a container-scoped setting to allow its user to bind ports 80 and 443.
- Zod validates backend configuration at startup. Validation errors identify fields without printing their values. Keep the environment file readable only by the deployment operator.
- The HTTP surface remains the liveness endpoint and the synthetic demo. The new domain services are internal. Future routes need administrator authorization for management and aggregate progress, and invitation-token authentication for participant access.
- Invitation tokens contain 32 random bytes. The event service stores a unique SHA-256 digest and returns the plaintext token only on participant creation or explicit rotation. Keep tokens out of logs and telemetry when adding routes.
- The reveal service returns one recipient name and the original reveal timestamp. Progress returns only participant and reveal counts. Closed events reject participant access.
- Preserve and protect PostgreSQL backups and Caddy state. Define deployment database roles and migration privileges before exposing database-backed features.
