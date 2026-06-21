# Multi-tenant B2B SSO over OIDC (proof of concept)

A small but complete demonstration of **enterprise SSO where each tenant brings its
own identity provider** (typically Okta). There is no single IdP. At login we resolve
the tenant from the user's **email domain**, look up that tenant's OIDC connection, and
run the **Authorization Code + PKCE** flow against *that* IdP — all behind **one shared
callback URL**.

> This is a POC: it favors a clear, runnable demo over production hardening. The OIDC
> flow steps are commented inline so the security reasoning is visible.

The UI is a **separate React app** (`/frontend`, Vite, :5173) that talks to the **Express
JSON API** (:3000) via **axios**. The two run on different origins, so the API enables
**CORS with credentials** and the browser sends the session cookie with every axios call.

> **Why the SSO redirect isn't an axios call.** Authorization Code + PKCE works by
> *full-page browser redirects*: the browser must navigate to Okta's login page and Okta
> must navigate back. An XHR/axios call can't render Okta's UI or follow that cross-origin
> redirect. So login-start and the callback are **browser navigations**; everything else
> (`/api/me`, `/api/logout`, and *computing* the Okta URL) is **axios**.

---

## Architecture at a glance

```
React app (:5173)        Express API (:3000)              Tenant IdP (Okta / mock)
   |  axios POST /auth/login/start {email,portal}                  |
   |-------------------------->|                                   |
   |                           |-- resolve tenant by email domain  |
   |                           |-- build OIDC client (discovery)   |
   |                           |-- store PKCE verifier+state+nonce  |
   |   { authorizationUrl } <--|   +portal in server-side session  |
   |  window.location = authorizationUrl  (BROWSER navigation)     |
   |-------------------------- authorization request ------------->|
   |                           |                          (user authenticates)
   |  302 to /auth/callback?code&state <---------------------------|
   |  (browser) GET /auth/callback ->|                             |
   |                           |-- openid-client validates state,  |
   |                           |   exchanges code w/ PKCE verifier, |
   |                           |   verifies ID token sig/iss/aud/   |
   |                           |   exp/nonce against IdP JWKS       |
   |                           |-- find-or-create User{tenantId,sub}|
   |                           |-- regenerate session, store userId |
   |  302 back to React: /dashboard or /admin  <-------------------|
   |  axios GET /api/me  ----->|  { authenticated, user, portal }  |
```

### Two portals (user vs admin)

There are two login pages — **`/`** (user) and **`/admin/login`** (admin). Each sends a
`portal` key (`user`/`admin`) with login-start; the backend validates it against an
allowlist, carries it through the session, and after callback redirects the browser to
that portal's page (`/dashboard` or `/admin`).

> This is **UI routing, not authorization** — whichever page you start from decides where
> you land; the backend does *not* check an admin role. Real gating would read an Okta
> **group claim** from the ID token at callback time (marked `TODO` in
> `src/routes/portal`-era code, now in the callback). The allowlist + fixed-path mapping
> deliberately avoids the classic **open-redirect** bug (never redirect to a
> browser-supplied URL).

### How a tenant is pinned (the important bit)

- The **email domain → SsoConnection** lookup decides both *which IdP* we authenticate
  against **and** *which tenant* the resulting user belongs to.
- Users are keyed on **`{ tenantId, sub }`** — never on email alone. The connection pins
  the tenant, so a matching email domain can never grant access to a *different* tenant,
  and one tenant's IdP can't mint or impersonate a user in another tenant.

---

## Project layout

```
src/                     ── Express JSON API + OIDC redirect endpoints (:3000)
  app.js                 Express app: CORS(credentials), JSON body, session, routers
  server.js              Mongo connect + start
  portals.js             PORTALS allowlist (user/admin) + frontendUrl() helper
  models/
    Tenant.js            name, slug, createdAt
    SsoConnection.js     tenantId, emailDomain (unique), issuer, clientId, clientSecret, enabled
    User.js              tenantId, sub, email, name, lastLoginAt  (unique index {tenantId, sub})
    index.js             registers all models
  routes/
    auth.js              POST /auth/login/start (-> {authorizationUrl}), GET /auth/callback
    api.js               GET /api/me, POST /api/logout   (consumed by axios)
  services/
    tenantResolver.js    email -> domain -> enabled SsoConnection (+tenant)
    oidcClient.js        openid-client Issuer/Client per connection (discovery cached)

frontend/                ── React app (Vite, :5173)
  vite.config.js         dev server on :5173
  .env                   VITE_API_URL=http://localhost:3000
  src/
    api.js               axios instance (withCredentials) + fetchMe/startLogin/logout
    auth.jsx             AuthProvider/useAuth — loads /api/me, exposes refresh()
    App.jsx              routes: / and /admin/login (login), /dashboard and /admin (portals)
    components/RequireAuth.jsx   route guard (redirects to the right login/portal)
    pages/Login.jsx      one login page parameterized by portal
    pages/Portal.jsx     one portal page parameterized by portal

scripts/
  seed.js                npm run seed     (one Tenant + one SsoConnection from .env)
  mockIdp.js             npm run mock-idp (optional local IdP, zero external accounts)
  smoke.js               (LEGACY — drove the old server-rendered HTML flow; see note below)
.env.example
```

> **Note on `npm run smoke`:** the smoke test was written for the previous
> server-rendered HTML flow (form POST `/auth/login` → HTML `/dashboard`). After the split
> to a JSON API it no longer matches the endpoints and is not maintained. Verify manually
> in the browser, or via the `curl` calls in the *Verify* section below.

---

## Prerequisites

- **Node.js LTS** (built and tested on Node 22)
- **MongoDB** running locally (e.g. `mongodb://127.0.0.1:27017`) or any Mongo URI

---

## Quick start — fully local, zero external accounts (recommended first run)

This uses the bundled **mock IdP**, so you don't need an Okta account to see the whole
flow work. You now run **two apps** (API + React) plus the mock IdP.

```bash
# --- backend (API) ---
npm install
cp .env.example .env          # defaults already point the seed at the mock IdP

# --- frontend (React) ---
cd frontend && npm install && cd ..

# terminal 1 — mock IdP on :9000
npm run mock-idp

# terminal 2 — seed the tenant+connection, then start the API on :3000
npm run seed
npm start

# terminal 3 — start the React dev server on :5173
cd frontend && npm run dev
```

Then open the **frontend** at <http://localhost:5173> (not :3000), enter
**`alice@acme.com`**, and continue. On the mock IdP's login screen type **any**
username/password (e.g. `alice` / `x`) — you'll be redirected back to the React app's
`/dashboard` showing the user and tenant. For the admin portal start at
<http://localhost:5173/admin/login>.

> The mock IdP serves one demo user. Whatever you type as the **username becomes the
> `sub`** (so it's stable across logins); the email/name are the fixed demo values from
> `.env` (`MOCK_IDP_USER_*`). Type the same username each time to reuse the same `User`.

### Verify the API without a browser

With the API running:

```bash
curl -s localhost:3000/api/me                                   # {"authenticated":false}
curl -s -H 'Content-Type: application/json' \
  -d '{"email":"alice@acme.com","portal":"user"}' \
  localhost:3000/auth/login/start                               # {"authorizationUrl":"..."}
```

---

## Point it at a real Okta dev org

### 1. Create a free Okta org

Sign up for an **Okta Integrator / Developer** org at
<https://developer.okta.com/signup/>. Your org URL looks like
`https://dev-12345678.okta.com`.

### 2. Create an OIDC web app

In the Okta Admin Console: **Applications → Applications → Create App Integration**.

- **Sign-in method:** `OIDC - OpenID Connect`
- **Application type:** `Web Application`
- Click **Next**, then set:
  - **Grant type:** enable **Authorization Code** (leave the others off)
  - **Sign-in redirect URIs:** `http://localhost:3000/auth/callback`
  - **Sign-out redirect URIs:** `http://localhost:3000/` (optional)
  - **Assignments:** allow access for yourself / everyone in the org so you can test
- Click **Save**.

### 3. Copy the credentials into `.env`

From the app's **General** tab:

| Okta value | `.env` variable |
|---|---|
| Client ID | `SEED_CLIENT_ID` |
| Client secret | `SEED_CLIENT_SECRET` |

For the **issuer** (`SEED_ISSUER`): in most dev orgs use the *default authorization
server*, i.e. `https://dev-12345678.okta.com/oauth2/default`. (You can confirm under
**Security → API → Authorization Servers** — copy the **Issuer URI**.) The app runs OIDC
discovery against `${issuer}/.well-known/openid-configuration`.

Set the email domain to a domain your Okta test users actually have, e.g.:

```ini
SEED_EMAIL_DOMAIN=yourcompany.com
SEED_ISSUER=https://dev-12345678.okta.com/oauth2/default
SEED_CLIENT_ID=0oaxxxxxxxxxxxxxxxx5d7
SEED_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

### 4. Seed and run

```bash
npm run seed
npm start                       # API on :3000
cd frontend && npm run dev      # React on :5173 (separate terminal)
```

Open the React app at <http://localhost:5173>, enter an email whose domain matches
`SEED_EMAIL_DOMAIN`, and you'll be redirected to Okta to authenticate. Okta returns to
the shared callback (`:3000/auth/callback`), the ID token is validated, and the browser is
redirected back to the React app's `/dashboard` (or `/admin`).

> The Okta **Sign-in redirect URI** stays `http://localhost:3000/auth/callback` — it's the
> *API* that talks to Okta, not the React app. Only register the API's callback.

---

## Login flow, step by step

1. **React `/` or `/admin/login`** — an email form (axios). The domain decides the
   tenant; the page decides the `portal`.
2. **`POST /auth/login/start`** (axios) — derive the domain, find the **enabled**
   `SsoConnection` (JSON **404** if none). Run discovery and build an `openid-client`
   client. Generate **PKCE** `code_verifier`/`code_challenge`, plus **`state`** (CSRF) and
   **`nonce`** (replay). Store verifier/state/nonce + connection id + **portal** in the
   **server-side session**; return `{ authorizationUrl }`. React then does
   `window.location = authorizationUrl` (browser navigation to the IdP).
3. **`GET /auth/callback`** (browser) — the single shared redirect URI. Reload the
   connection from the session, rebuild the client, and let `openid-client` validate
   `state`, exchange the `code` using the PKCE `code_verifier`, and verify the **ID token
   signature against the IdP JWKS** plus `iss` / `aud` / `exp` / `nonce`. Extract `sub`,
   `email`, `name`; **find-or-create `User` on `{ tenantId, sub }`**; update `lastLoginAt`;
   **regenerate the session id** (anti-fixation); store `userId` + `tenantId` + `portal`;
   **302 the browser back to the React app** (`/dashboard` or `/admin`). On failure it
   redirects to the portal's login with `?error=`.
4. **React `/dashboard` or `/admin`** — protected by `RequireAuth`, which calls
   **`GET /api/me`** (axios) and renders the user's email, name, and tenant.
5. **`POST /api/logout`** (axios) — destroys the server-side session and clears the cookie;
   React then refreshes `/api/me` and returns to the login page.

---

## Security notes

- **Authorization Code + PKCE** (`S256`) — no implicit flow, no tokens in the URL fragment.
- **ID token validation is delegated to `openid-client`** (JWKS signature + `iss`/`aud`/
  `exp`/`nonce`) — not hand-rolled.
- **`state`** (CSRF) and **`nonce`** (replay) are generated server-side, round-tripped
  through the session, and checked on callback.
- **Tenant isolation**: users are keyed on `{ tenantId, sub }`. The resolved connection
  pins the tenant; an email-domain match alone never crosses tenants.
- **Sessions**: server-side (Mongo via `connect-mongo`); the cookie is **HTTP-only**,
  **SameSite=Lax**, and **Secure in production**. Session id is **regenerated on login**.
- **CORS**: the API allows the React origin **explicitly** (`FRONTEND_URL`, never `*`) with
  **`credentials: true`**; axios uses **`withCredentials`** so the cookie crosses origins.
  On localhost this works with `SameSite=Lax` because `:3000` and `:5173` are the *same
  site* (ports are ignored for SameSite). A real **cross-site** deployment (different
  domains) needs `SameSite=None; Secure` over HTTPS.
- **Open-redirect safety**: the `portal` field is validated against an allowlist and mapped
  to a fixed path; the backend never redirects to a browser-supplied URL.
- **Portal routing is not authorization** — see the *Two portals* note above. Gating the
  admin portal requires an Okta group claim check at callback time.
- HTTPS is assumed in production (`NODE_ENV=production` enables Secure cookies; the app
  also `trust proxy`s a TLS-terminating reverse proxy).

---

## Decisions made (so you don't have to ask)

- **`openid-client` v5** (CommonJS, `Issuer`/`Client` API) was chosen over the ESM-only v6
  so the whole POC stays in one clean CommonJS style and maps directly to the
  "build an issuer/client per connection" model. Discovery results are cached per issuer.
- **Split frontend/backend** — the UI is a **React (Vite) app** that consumes the Express
  **JSON API** over **axios**, instead of server-rendered HTML. This makes the API/identity
  boundary explicit and shows exactly which steps are API calls vs OIDC browser redirects.
- **Client secret is stored in plaintext** in `SsoConnection`, with a
  `// TODO: encrypt at rest` marker, per the POC scope.
- The mock IdP **auto-grants scopes** (no consent screen) and **puts email/name in the ID
  token** (`conformIdTokenClaims: false`) so it behaves like Okta for this app and keeps
  the demo to a single login step.

---

## Out of scope (intentionally not built)

SAML, SCIM provisioning, roles/permissions, password login, multiple IdPs per tenant,
client-secret encryption beyond the TODO, Docker, CI, and tests beyond the smoke check.

---

## Troubleshooting

- **`MongooseServerSelectionError`** — start MongoDB or fix `MONGO_URI`.
- **404 on login** — the email's domain has no enabled `SsoConnection`. Check
  `SEED_EMAIL_DOMAIN` matches the email you typed and re-run `npm run seed`.
- **Okta `redirect_uri` mismatch** — the sign-in redirect URI in Okta must be exactly
  `http://localhost:3000/auth/callback` and match `BASE_URL` in `.env`.
- **Login fails after Okta** — usually a clock skew (`exp`) or the wrong `SEED_ISSUER`
  (use the `/oauth2/default` authorization-server issuer, not the bare org URL, unless
  your app is registered against the org server).
