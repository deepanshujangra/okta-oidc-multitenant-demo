// Central registration point for all Mongoose models. Requiring this module
// guarantees every model (including ones only referenced via `populate`, like
// Tenant) is registered before use.
module.exports = {
  Tenant: require('./Tenant'),
  SsoConnection: require('./SsoConnection'),
  User: require('./User'),
};
