const SsoConnection = require('../models/SsoConnection');

// Extract the domain portion of an email address, normalized to lowercase.
// Returns null if the input doesn't look like an email.
function domainFromEmail(email) {
  if (typeof email !== 'string') return null;
  const at = email.lastIndexOf('@');
  if (at === -1 || at === email.length - 1) return null;
  return email.slice(at + 1).trim().toLowerCase();
}

// Resolve which tenant/connection an inbound login belongs to, purely from the
// email domain. We return the *enabled* connection for that domain (with its
// tenant populated) or null if there is none.
//
// This is the heart of the multi-tenant routing: there is no global IdP, so the
// domain -> connection mapping decides which IdP we authenticate against AND
// which tenant the resulting user is pinned to.
async function resolveConnectionByEmail(email) {
  const domain = domainFromEmail(email);
  if (!domain) return null;

  const connection = await SsoConnection.findOne({
    emailDomain: domain,
    enabled: true,
  }).populate('tenantId');

  return connection; // null if no enabled connection for this domain
}

module.exports = { domainFromEmail, resolveConnectionByEmail };
