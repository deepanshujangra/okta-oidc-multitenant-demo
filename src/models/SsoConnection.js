const mongoose = require('mongoose');

// An SsoConnection is one tenant's OIDC relationship with its own IdP.
// We resolve which connection to use at login time by the user's email domain.
const ssoConnectionSchema = new mongoose.Schema({
  tenantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Tenant',
    required: true,
  },

  // The email domain that routes to this connection, e.g. "acme.com".
  // Unique so a given domain maps to exactly one tenant/connection — this is
  // what pins the tenant for an inbound login.
  emailDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },

  // OIDC issuer URL, e.g. "https://acme.okta.com/oauth2/default".
  // openid-client runs discovery against `${issuer}/.well-known/openid-configuration`.
  issuer: { type: String, required: true },

  clientId: { type: String, required: true },

  // TODO: encrypt at rest. For this POC the secret is stored in plaintext.
  clientSecret: { type: String, required: true },

  // Lets an operator disable a tenant's SSO without deleting the record.
  enabled: { type: Boolean, default: true },
});

module.exports = mongoose.model('SsoConnection', ssoConnectionSchema);
