require('dotenv').config();
const Provider = require('oidc-provider');

// ---------------------------------------------------------------------------
// Optional LOCAL mock IdP so the whole SSO flow can be demoed on localhost with
// ZERO external accounts. It speaks standard OIDC discovery + Authorization
// Code + PKCE, so the main app talks to it exactly as it would to Okta.
//
// It serves ONE demo user (configured via .env). On the login screen you can
// type anything for username/password — `findAccount` ignores it and always
// returns the configured demo identity, so `sub`/`email`/`name` are deterministic.
// ---------------------------------------------------------------------------

const PORT = parseInt(process.env.MOCK_IDP_PORT || '9000', 10);
const ISSUER = `http://localhost:${PORT}`;
const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

const CLIENT_ID = process.env.SEED_CLIENT_ID || 'poc-client';
const CLIENT_SECRET = process.env.SEED_CLIENT_SECRET || 'poc-client-secret';

const DEMO_SUB = process.env.MOCK_IDP_USER_SUB || '00mockuser0001';
const DEMO_EMAIL = process.env.MOCK_IDP_USER_EMAIL || 'alice@acme.com';
const DEMO_NAME = process.env.MOCK_IDP_USER_NAME || 'Alice Example';

const configuration = {
  clients: [
    {
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uris: [`${BASE_URL}/auth/callback`],
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_basic',
    },
  ],

  // Require PKCE, matching what the app sends.
  pkce: { methods: ['S256'], required: () => true },

  // Built-in dev login/consent screens so we don't have to render our own.
  features: {
    devInteractions: { enabled: true },
  },

  // Put scope-derived claims (email, name) INTO the ID token, like Okta does,
  // so the app can read them from tokenSet.claims() without a userinfo call.
  conformIdTokenClaims: false,

  // Which claims are available under each scope.
  claims: {
    openid: ['sub'],
    email: ['email', 'email_verified'],
    profile: ['name'],
  },

  // Auto-grant the requested scopes so the demo never shows a consent screen —
  // after the login prompt you go straight back to the app. (A real IdP would
  // show consent; we skip it to keep the localhost demo to a single step.)
  loadExistingGrant: async (ctx) => {
    const existing =
      ctx.oidc.result?.consent?.grantId ||
      ctx.oidc.session.grantIdFor(ctx.oidc.client.clientId);
    if (existing) return ctx.oidc.provider.Grant.find(existing);

    const grant = new ctx.oidc.provider.Grant({
      clientId: ctx.oidc.client.clientId,
      accountId: ctx.oidc.session.accountId,
    });
    grant.addOIDCScope(ctx.oidc.params.scope);
    await grant.save();
    return grant;
  },

  // The typed username becomes the account id == `sub` (so it stays stable
  // across logins, and the app's find-or-create on { tenantId, sub } is
  // deterministic). Email/name are the fixed demo values so they always match
  // the seeded tenant's domain. Tip: type the same username each time (e.g.
  // the configured demo sub) to get the same User row.
  findAccount: async (_ctx, id) => ({
    accountId: id,
    async claims() {
      return {
        sub: id,
        email: DEMO_EMAIL,
        email_verified: true,
        name: DEMO_NAME,
      };
    },
  }),

  cookies: {
    keys: ['mock-idp-dev-key-not-for-production'],
  },
};

const oidc = new Provider(ISSUER, configuration);

// Surface internal errors to the console (the default just renders a page).
oidc.on('server_error', (ctx, err) => {
  console.error('Mock IdP server_error:', err);
});

// oidc-provider refuses http issuers unless we explicitly allow it for the
// localhost demo. (Never do this in production.)
const { invalidate: orig } = oidc.Client.Schema.prototype;
oidc.Client.Schema.prototype.invalidate = function invalidate(message, code) {
  if (code === 'implicit-force-https' || code === 'implicit-forbid-localhost') return;
  orig.call(this, message);
};

oidc.listen(PORT, () => {
  console.log(`Mock IdP (oidc-provider) running at ${ISSUER}`);
  console.log(`Discovery: ${ISSUER}/.well-known/openid-configuration`);
  console.log(`Registered client: ${CLIENT_ID}  ->  redirect ${BASE_URL}/auth/callback`);
  console.log(`Demo user: ${DEMO_EMAIL} (sub=${DEMO_SUB})`);
  console.log('On the login screen, type ANY username/password to continue.');
});
