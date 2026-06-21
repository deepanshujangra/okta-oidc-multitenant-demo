// Single source of truth for the two portals. The frontend sends a portal KEY
// (not a URL); we validate it against this allowlist and map it to a known
// FRONTEND path. Never redirect to a raw URL supplied by the browser — that is
// the classic open-redirect bug. Mapping a fixed key -> fixed path avoids it.
//
// `home`/`login` are paths in the REACT app; the backend prefixes them with
// FRONTEND_URL when it redirects the browser after the OIDC callback.
const PORTALS = {
  user: { label: 'User portal', login: '/', home: '/dashboard' },
  admin: { label: 'Admin portal', login: '/admin/login', home: '/admin' },
};

// Coerce arbitrary input to a known portal key, defaulting to 'user'.
function normalizePortal(value) {
  return Object.prototype.hasOwnProperty.call(PORTALS, value) ? value : 'user';
}

// Absolute URL into the React app, used for post-callback browser redirects.
function frontendUrl(path = '/') {
  const base = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  return base + path;
}

module.exports = { PORTALS, normalizePortal, frontendUrl };
