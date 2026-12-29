# Dev environment (review before production)

Work for the client happens on the `dev` branch. Every push to `dev` runs the
tests, then deploys to **http://31.97.131.31:8081**. That is the same VPS as
production, on the same database, with no DNS change. The client reviews the
change there. Once they approve, `dev` is merged into `main`, and the push to
`main` deploys myzakat.org as before.

```
feature work ──push──▶ dev ──tests──▶ http://31.97.131.31:8081   (client reviews)
                         │
                         └──PR / merge──▶ main ──tests + e2e──▶ myzakat.org
```

## Access

- A password protects every page (HTTP basic auth). The user and password
  come from the `DEV_BASIC_AUTH` repository secret (`user:password`). `/api`
  is left open: the admin console's own login travels in the same
  `Authorization` header and would otherwise be refused by nginx. Sign in to
  the admin with your usual production account (same database).
- Search engines are kept out: `X-Robots-Tag: noindex` on every page and a
  `robots.txt` that disallows everything.
- HTTP only: there is no certificate without a domain name. Do not reuse a real
  password for the reviewer account.

## What dev shares with production, and how production is protected

| Shared | Consequence | Protection |
|---|---|---|
| Database | Anything saved in dev's admin console (a slide, a setting, a project) is live on myzakat.org at once. | Tell the reviewer. Try out content changes with a slide or setting that is switched off. |
| Schema | The dev deploy applies new *additive* ("pre") migrations to the shared database before `main` has the code. | Migrations on `dev` must only add things: no DROP, no RENAME, no NOT NULL on existing data. `--phase post` never runs from dev. Never edit a migration once it has reached dev: its checksum is recorded. |
| Email queue (Redis) | An email dev queues (for example a sign-up confirmation) is sent by production's worker, with links back to dev. | No worker runs in dev, so nothing is sent twice. |
| Media (MinIO, Drive, upload volume) | Dev shows the same photos. | Dev never deletes files: its start-up clean-up is off (`STARTUP_MEDIA_CLEANUP=false`). |
| Stripe | — | Dev only ever uses **test** keys (`DEV_STRIPE_*` secrets). The deploy refuses anything other than `sk_test_` / `pk_test_`. Without those secrets, payments are off in dev. A test donation leaves a *pending* row in the shared database: no webhook comes back to dev. |
| Logs | Dev's logs reach Loki. | They carry `service="backend-dev"`. Production's panels select `service="backend"`. |

## Repository secrets

Set these in GitHub under Settings → Secrets and variables → Actions:

| Secret | Required | Value |
|---|---|---|
| `DEV_BASIC_AUTH` | yes | `user:password` for the reviewer |
| `DEV_STRIPE_SECRET_KEY` | no | Stripe **test** secret key, `sk_test_…` |
| `DEV_STRIPE_PUBLISHABLE_KEY` | no | Stripe **test** publishable key, `pk_test_…` |

The optional repository *variable* `DEV_PUBLIC_HOST` overrides the address
(default `31.97.131.31`).

## Files

- `docker-compose.dev.yml`: the two dev services (`backend-dev` and
  `frontend-dev`), joined to production's private network and upload volume.
- `frontend/nginx.dev.conf`: password, noindex, and `/api` → `backend-dev`.
- `.github/workflows/deploy.yml`, job `deploy-dev`: checks the keys, checks
  out `dev` in `/root/dev/my-zakat`, finds production's network and volume,
  writes the password file, applies the "pre" migrations, builds and starts
  the services, then checks that the site answers 401 without the password
  and 200 with it.

## Merging to production

1. The client approves on port 8081.
2. Open a pull request from `dev` to `main` (`gh pr create --base main --head dev`).
   The tests run on the PR.
3. Merge it. The push to `main` runs the tests, the e2e suite and the
   production deploy. Its migrations step finds dev's migrations already
   applied and skips them.

To stop dev, run `docker rm -f myzakat-dev-frontend myzakat-dev-backend` on
the VPS. The next push to `dev` starts it again.
