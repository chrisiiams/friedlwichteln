# Security

- Keep deployment credentials and real participant data outside the repository. The development database password is disposable and its host port binds to loopback.
- Production publishes only Caddy ports. PostgreSQL is attached to an internal database network with Fastify. Caddy and Fastify share the edge network.
- The Fastify and Caddy containers run as unprivileged users. Caddy uses a container-scoped setting to allow its user to bind ports 80 and 443.
- Zod validates backend configuration at startup. Validation errors identify fields without printing their values. Keep the environment file readable only by the deployment operator.
- The deployed foundation exposes the public liveness endpoint and the synthetic demo. Access control, real invitation validation and private server-side assignments must be implemented before storing or serving family data.
- Preserve and protect PostgreSQL backups and Caddy state. When production models are added, define the database role and migration privileges before exposing database-backed features.
