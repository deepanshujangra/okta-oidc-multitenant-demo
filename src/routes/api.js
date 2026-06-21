const express = require('express');
const User = require('../models/User');
const { normalizePortal } = require('../portals');

const router = express.Router();

// ---------------------------------------------------------------------------
// GET /api/me — the React app calls this on load to learn if there's a session.
// Returns { authenticated: false } or { authenticated: true, user, portal }.
// ---------------------------------------------------------------------------
router.get('/me', async (req, res, next) => {
  try {
    if (!req.session || !req.session.userId) {
      return res.json({ authenticated: false });
    }

    const user = await User.findById(req.session.userId).populate('tenantId');
    if (!user) {
      // Session points at a user that no longer exists — clear it.
      return req.session.destroy(() => res.json({ authenticated: false }));
    }

    res.json({
      authenticated: true,
      portal: normalizePortal(req.session.portal),
      user: {
        email: user.email,
        name: user.name,
        tenant: user.tenantId ? user.tenantId.name : null,
        lastLoginAt: user.lastLoginAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/logout — destroy the server-side session and clear the cookie.
// ---------------------------------------------------------------------------
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

module.exports = router;
