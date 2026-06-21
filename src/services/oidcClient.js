const { Issuer } = require('openid-client');

// The single shared redirect URI used by EVERY tenant. One callback serves all
// IdPs; we recover which connection to use from the session, not the URL.
function redirectUri() {
  const base = process.env.BASE_URL || 'http://localhost:3000';
  return `${base.replace(/\/$/, '')}/auth/callback`;
}

// Discovery results are network calls, so cache the discovered Issuer per
// issuer URL. (Client objects are cheap and per-request, so we don't cache
// those.) For a POC an in-process Map is fine.
const issuerCache = new Map();

async function getIssuer(issuerUrl) {
  if (issuerCache.has(issuerUrl)) return issuerCache.get(issuerUrl);
  // Discovery fetches `${issuerUrl}/.well-known/openid-configuration`, giving
  // us the authorization/token/jwks endpoints and supported algorithms.
  const issuer = await Issuer.discover(issuerUrl);
  issuerCache.set(issuerUrl, issuer);
  return issuer;
}

// Build an openid-client `Client` for a given SsoConnection. The client knows
// the tenant's credentials and our shared redirect URI, and is configured for
// the Authorization Code flow (`response_types: ['code']`).
async function buildClientForConnection(connection) {
  const issuer = await getIssuer(connection.issuer);
  return new issuer.Client({
    client_id: connection.clientId,
    client_secret: connection.clientSecret,
    redirect_uris: [redirectUri()],
    response_types: ['code'],
  });
}

module.exports = { buildClientForConnection, redirectUri };
