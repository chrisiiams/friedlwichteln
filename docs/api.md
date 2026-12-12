# REST API

Send requests to the frontend origin under `/api`. Application startup requires PostgreSQL and the application schema. `GET /api/health` reports process liveness. `GET /api/ready` returns 200 when PostgreSQL responds and 503 when it is unavailable. Health-only mode is limited to an explicitly configured test process without a database. API responses use `Cache-Control: no-store`.

## Participant endpoints

Send the invitation secret as `Authorization: Bearer <token>`. Tokens are never accepted as query parameters. Missing, invalid, rotated and closed-event tokens return 401. GET requests do not reveal assignments.

| Endpoint                        | Success response                                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------------------------- |
| `GET /api/participant/me`       | 200 with `participantName`, `eventName`, `eventStatus` and `hasRevealed`                           |
| `GET /api/participant/progress` | 200 with `total` and `revealed`                                                                    |
| `POST /api/participant/reveal`  | 200 with `recipientName` and `firstRevealedAt` as an ISO timestamp. Repeats return the same result |

## Administrator endpoints

Configure `ADMIN_PASSWORD_HASH` using the [local password hash command](deployment.md). Login issues an eight-hour session cookie. Send that cookie with subsequent administrator requests. Every write also requires an `Origin` header equal to `APP_ORIGIN`, including login and logout.

| Endpoint                                                              | Body and success response                                                                        |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `POST /api/admin/login`                                               | JSON with `password`. Returns 204 and sets a fresh session cookie                                |
| `POST /api/admin/logout`                                              | Returns 204, invalidates the session and expires the cookie                                      |
| `GET /api/admin/events`                                               | 200 with a list of events                                                                        |
| `POST /api/admin/events`                                              | JSON with `name`. Returns 201 with the event                                                     |
| `GET /api/admin/events/:id`                                           | 200 with the event and participant IDs, names and reveal flags                                   |
| `POST /api/admin/events/:id/participants`                             | JSON with `name`. Returns 201 with participant details and a one-time plaintext invitation token |
| `DELETE /api/admin/events/:id/participants/:participantId`            | 204                                                                                              |
| `POST /api/admin/events/:id/participants/:participantId/rotate-token` | 200 with the replacement plaintext token. Immediately revokes the old token                      |
| `POST /api/admin/events/:id/draw`                                     | 200 with the event in `DRAWN`                                                                    |
| `POST /api/admin/events/:id/close`                                    | 200 with the event in `CLOSED`                                                                   |

Event objects contain `id`, `name`, `status`, `createdAt` and `updatedAt`. Each participant in administrator event details contains `id`, `name`, `hasRevealed`, nullable ISO timestamp `firstRevealedAt`, and `hasPhoto`. The response excludes storage keys, token hashes and assignment mappings. The administrator frontend checks its existing session with `GET /api/admin/events`.

Endpoints without a documented body accept an empty request. Membership changes require a draft. Drawing requires a draft with at least two people, and closing requires a drawn event.

## Photographs

- `GET /api/participant/me/photo` returns the bearer participant’s own photograph as private WebP, including before reveal. Unknown or closed-event invitations return 401, and a missing photo returns 404. The route accepts no participant ID.

- `PUT /api/admin/events/:id/participants/:participantId/photo` uploads or replaces a photograph. Send one multipart file field named `photo`. A successful upload returns 204.
- `DELETE /api/admin/events/:id/participants/:participantId/photo` removes the reference and returns 204.
- `GET /api/participant/recipient-photo` returns the authenticated participant’s revealed recipient photograph as `image/webp` with `X-Content-Type-Options: nosniff`. It accepts no recipient ID. It returns 409 before reveal and 404 when no photograph is available.

Use personal participant links in the form `/#token=INVITATION_TOKEN`. JPEG, PNG and static WebP uploads are limited to 4 MiB per file plus 16 KiB of multipart overhead, 6000 pixels per side and 16 million decoded pixels. Invalid images return 400, oversized bodies return 413 and invalid event/participant pairs return 404. The regular JSON body limit remains 8 KiB.

## Errors and limits

Errors have the shape `{"error":{"code":"INVALID_REQUEST","message":"Request validation failed"}}`. Expect 400 for malformed input, 401 for missing or invalid credentials, 403 for a rejected Origin, 404 for missing resources, 409 for lifecycle conflicts, 413 for bodies over 8 KiB, 415 for unsupported content types, 429 for rate limits and 500 for unexpected failures. Rate-limited responses include `Retry-After`.

Limits per backend process are 5 logins, 120 administrator requests and 300 participant requests per 60 seconds. Login and participant budgets are independent.
