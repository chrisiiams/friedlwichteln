# WIC-008 verification

Windows verification passed Prettier, ESLint, TypeScript, the production npm build, Prisma validation and all three migrations. Vitest passed 18 unit and injection tests and 19 integration tests against isolated PostgreSQL 17.

| Playwright engine | Result | Audio verification                                                       |
| ----------------- | ------ | ------------------------------------------------------------------------ |
| Chromium          | 9/9    | Initialization, mute, unmute and visibility changes                      |
| Firefox           | 9/9    | Initialization, mute, unmute and visibility changes                      |
| WebKit            | 9/9    | Silent fallback on the Windows runner, where AudioContext is unavailable |

The real API scenarios exercised desktop and mobile layouts, keyboard boot, reduced motion, manually opening Wichteln.exe, invitation switching and photo URL revocation, progress, reveal, and the administration lifecycle. Screenshots are written to engine-specific folders in the ignored `test-results/wic-005-006` directory. A keyboard-start failure and a WebKit-specific test assumption were resolved before the final run. Physical Safari and iOS, including native audio and clipboard behavior, remain to be verified.

Docker Desktop's Linux engine built both serving images and validated both Compose configurations and the production Caddy configuration. An isolated loopback gateway served the frontend and direct `/admin` navigation and proxied readiness. The backend and PostgreSQL had no published host ports. The rehearsal exercised migrations, Prisma, Sharp, production cookie attributes, non-root photo storage, database outage and recovery, container recreation and persistence. Image metadata, backend filesystem and compiled frontend checks found no rehearsal credentials.

A second Compose project restored a timestamped backup of synthetic data. The event, participants, existing invitation, assignment, first reveal timestamp, photo reference and photo bytes matched the source. The photo volume was writable by the backend user and retained its permissions. Temporary containers, networks and volumes were removed.

The remaining npm advisory is in Prisma migration tooling. See [the security report](security.md#dependency-audit). Before a release, WIC-009 still needs immutable images, VPS secrets and migration access, public DNS and TLS verification, and scheduled encrypted off-server backups with restore monitoring. The GitHub Actions workflow was updated and remains to be run on GitHub.
