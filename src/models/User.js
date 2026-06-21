const mongoose = require('mongoose');

// A User is an identity within a single tenant. We key users on
// { tenantId, sub } — the IdP subject, scoped to the tenant — NEVER on email
// alone. Email can change or collide; `sub` is the IdP's stable identifier and
// scoping it by tenant prevents one tenant's IdP from impersonating a user in
// another tenant.
const userSchema = new mongoose.Schema({
  tenantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Tenant',
    required: true,
  },

  // Subject identifier from the IdP's ID token (the `sub` claim).
  sub: { type: String, required: true },

  email: { type: String, required: true },
  name: { type: String },
  lastLoginAt: { type: Date },
});

// One identity per (tenant, IdP-subject) pair.
userSchema.index({ tenantId: 1, sub: 1 }, { unique: true });

module.exports = mongoose.model('User', userSchema);
