const mongoose = require('mongoose');

// A Tenant is one enterprise customer. Each tenant brings its own IdP via an
// SsoConnection. The tenant is the security boundary: users always belong to
// exactly one tenant.
const tenantSchema = new mongoose.Schema({
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Tenant', tenantSchema);
