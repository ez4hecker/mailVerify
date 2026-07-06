# GrowthInfi Email Verifier API

Backend-only email verification service used by the GrowthInfi frontend. This repository does not build or serve a user-facing frontend.

## Requirements

- Node.js 20
- Docker and Docker Compose for container deployment
- Outbound TCP port 25 access for SMTP verification
- A domain and sender identity configured for verification probes

## Configuration

Create `backend/.env` from `backend/.env.example`. At minimum, configure:

```env
PORT=5000
CORS_ORIGIN=https://app.teamgrowthinfi.com,https://tools.teamgrowthinfi.com
SESSION_SECRET=replace-with-a-long-random-secret
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace-with-a-strong-password
MX_DOMAIN=example.com
EM_DOMAIN=example.com
```

Environment files are runtime configuration. They are excluded from Git and are not copied into the Docker image.

## Local Development

```bash
cd backend
npm ci
npm test
npm start
```

Health endpoints:

- `GET /api/health`
- `GET /api/verifier/health`
- `GET /api/auth/health`

## Programmatic Verification

The server-side GrowthInfi integration should keep the MailVerify API key in a server-only environment variable.

Submit up to 10,000 emails:

```http
POST /api/verifier/v1/verify
Authorization: Bearer <api-key>
Content-Type: application/json

{"emails":["one@example.com","two@example.com"]}
```

Poll the returned `verification_request_id`:

```http
GET /api/verifier/verification/<id>/status
Authorization: Bearer <api-key>
```

Fetch paginated results:

```http
GET /api/verifier/verification/<id>/results?page=1&per_page=100
Authorization: Bearer <api-key>
```

See `documentations/API_REFERENCE.md` and the Postman collection for the complete API contract.

## Docker Deployment

From the repository root:

```bash
docker compose config
docker compose build
docker compose up -d
docker compose ps
docker compose logs -f
```

The Compose service binds `127.0.0.1:5000`; expose it through Nginx rather than directly to the internet. Runtime data persists under `.data/`:

- `.data/db` for SQLite databases
- `.data/csv` for uploaded CSV files
- `.data/logs` for application logs

Stop the service with:

```bash
docker compose down
```
