const express = require('express');
const { generators } = require('openid-client');

const { resolveConnectionByEmail } = require('../services/tenantResolver');
const { buildClientForConnection } = require('../services/oidcClient');
const SsoConnection = require('../models/SsoConnection');
const User = require('../models/User');
const { PORTALS, normalizePortal, frontendUrl } = require('../portals');

const router = express.Router();

// ---------------------------------------------------------------------------
// POST /auth/login/start   (called by the React app via axios)
// Resolve tenant by email domain, build the Okta authorization URL, and return
// it as JSON. The browser then navigates to it (window.location = url). We can't
// do the redirect-to-Okta over axios, but we CAN compute the URL over axios.
// ---------------------------------------------------------------------------
router.post('/login/start', async (req, res, next) => {
  try {
    const email = (req.body.email || '').trim();
    // Which portal did the user start from? Validated against an allowlist so an
    // attacker can't smuggle an arbitrary redirect target through this field.
    const portal = normalizePortal(req.body.portal);

    // STEP 1 — Resolve which tenant/IdP this email belongs to, purely by domain.
    const connection = await resolveConnectionByEmail(email);
    if (!connection) {
      return res.status(404).json({ error: 'No SSO is configured for that email domain.' });
    }

    // STEP 2 — Build an openid-client Client for THIS tenant's IdP (discovery
    // gives us its endpoints + JWKS).
    const client = await buildClientForConnection(connection);

    // STEP 3 — Generate PKCE + CSRF/replay material.
    //   code_verifier/code_challenge -> PKCE  (binds token call to this flow)
    //   state                        -> CSRF  (round-tripped)
    //   nonce                        -> replay (bound into id_token)
    const code_verifier = generators.codeVerifier();
    const code_challenge = generators.codeChallenge(code_verifier);
    const state = generators.state();
    const nonce = generators.nonce();

    // STEP 4 — Stash everything we need to validate the callback in the
    // server-side session. The browser never sees the code_verifier/nonce.
    req.session.oidc = {
      connectionId: connection._id.toString(),
      code_verifier,
      state,
      nonce,
      portal, // remembered across the IdP round-trip to decide where to land
    };

    // STEP 5 — Compute the IdP authorization URL the browser will navigate to.
    const authorizationUrl = client.authorizationUrl({
      scope: 'openid email profile',
      code_challenge,
      code_challenge_method: 'S256',
      state,
      nonce,
    });

    // Persist the session (Set-Cookie) before responding so the verifier
    // survives the round-trip; then hand the URL back to React.
    req.session.save((err) => {
      if (err) return next(err);
      res.json({ authorizationUrl });
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /auth/callback — the single shared redirect URI for ALL tenants.
// Okta redirects the BROWSER here. We validate, then 302 the browser back into
// the React app (success -> portal home, failure -> portal login with ?error).
// ---------------------------------------------------------------------------
router.get('/callback', async (req, res, next) => {
  const pending = req.session.oidc;
  const portal = normalizePortal(pending && pending.portal);
  const fail = (msg) =>
    res.redirect(frontendUrl(`${PORTALS[portal].login}?error=${encodeURIComponent(msg)}`));

  try {
    if (!pending) {
      return fail('No login in progress. Please start again.');
    }

    // STEP 1 — Recover the connection from the SESSION (not from any URL param),
    // so the tenant is exactly the one we started the flow with.
    const connection = await SsoConnection.findOne({
      _id: pending.connectionId,
      enabled: true,
    }).populate('tenantId');
    if (!connection) {
      return fail('SSO connection is no longer available.');
    }

    // STEP 2 — Rebuild the same client and let openid-client do the heavy
    // lifting: verify `state`, exchange `code` with our PKCE `code_verifier`,
    // validate the ID token signature against the IdP JWKS, and check
    // `iss`, `aud`, `exp`, and `nonce`.
    const client = await buildClientForConnection(connection);
    const params = client.callbackParams(req);
    const tokenSet = await client.callback(client.metadata.redirect_uris[0], params, {
      code_verifier: pending.code_verifier,
      state: pending.state,
      nonce: pending.nonce,
    });

    // STEP 3 — Pull the verified identity claims from the ID token.
    const claims = tokenSet.claims();
    const sub = claims.sub;
    const emailClaim = claims.email || '';
    const nameClaim = claims.name || claims.preferred_username || emailClaim;

    const tenantId = connection.tenantId._id;

    // STEP 4 — Find-or-create the user keyed on { tenantId, sub }. We NEVER key
    // on email — the connection pins the tenant, and `sub` identifies the user
    // within it.
    const user = await User.findOneAndUpdate(
      { tenantId, sub },
      {
        $set: { email: emailClaim, name: nameClaim, lastLoginAt: new Date() },
        $setOnInsert: { tenantId, sub },
      },
      { new: true, upsert: true }
    );

    // STEP 5 — Regenerate the session id (prevents session fixation), store the
    // authenticated identity, then 302 the browser back into the React app.
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = user._id.toString();
      req.session.tenantId = tenantId.toString();
      req.session.portal = portal; // so /api/me can report the right portal
      req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        res.redirect(frontendUrl(PORTALS[portal].home));
      });
    });
  } catch (err) {
    // openid-client throws on any validation failure (bad state, nonce mismatch,
    // signature/iss/aud/exp failure, etc.). Treat all as auth failure.
    console.error('OIDC callback error:', err.message);
    return fail('Login failed: ' + err.message);
  }
});

module.exports = router;
