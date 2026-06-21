// Gate for protected pages: a request is authenticated iff the session carries
// a userId (set only after a fully validated OIDC login + session regenerate).
module.exports = function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.redirect('/');
};
