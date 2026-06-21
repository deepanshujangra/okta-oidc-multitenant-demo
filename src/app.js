const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const cors = require('cors');

const authRouter = require('./routes/auth');
const apiRouter = require('./routes/api');

// Build and configure the Express app. This is now a pure JSON API + OIDC
// redirect endpoints; the UI lives in the separate React app (see /frontend).
function createApp() {
  const app = express();

  // Behind a TLS-terminating proxy in prod, trust it so Secure cookies work.
  app.set('trust proxy', 1);

  // CORS: the React dev server runs on a DIFFERENT origin (port), so the API
  // must explicitly allow it AND allow credentials, otherwise the browser will
  // refuse to send/accept the session cookie on axios calls.
  const frontendOrigin = process.env.FRONTEND_URL || 'http://localhost:5173';
  app.use(
    cors({
      origin: frontendOrigin, // must be the exact origin, NOT '*', when credentials:true
      credentials: true, // allow the Set-Cookie / Cookie header to cross origins
    })
  );

  // Parse JSON bodies (the React app posts JSON, not form-encoded data).
  app.use(express.json());

  const isProd = process.env.NODE_ENV === 'production';

  // Server-side sessions stored in MongoDB. The cookie holds only the session
  // id; all OIDC state (code_verifier/state/nonce) and the logged-in identity
  // live server-side.
  app.use(
    session({
      name: 'connect.sid',
      secret: process.env.SESSION_SECRET || 'dev-insecure-secret',
      resave: false,
      saveUninitialized: false,
      store: MongoStore.create({ mongoUrl: process.env.MONGO_URI }),
      cookie: {
        httpOnly: true, // not readable by JS — mitigates XSS cookie theft
        // 'lax' works here because localhost:3000 and localhost:5173 are the
        // SAME SITE (ports are ignored for SameSite), so the cookie is sent on
        // both the axios calls and the top-level Okta->callback redirect. In a
        // real cross-SITE deployment you'd need sameSite:'none' + secure:true.
        sameSite: 'lax',
        secure: isProd, // HTTPS-only cookies in prod (assumes TLS termination)
        maxAge: 1000 * 60 * 60 * 8, // 8h
      },
    })
  );

  // OIDC redirect endpoints (browser navigations, not axios):
  //   GET  /auth/callback   <- Okta redirects the browser here
  // plus the axios-friendly login starter:
  //   POST /auth/login/start -> returns { authorizationUrl }
  app.use('/auth', authRouter);

  // JSON API consumed by the React app via axios.
  app.use('/api', apiRouter);

  // Health check for the smoke test.
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  // Last-resort error handler — JSON, since clients are API consumers.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  });

  return app;
}

module.exports = { createApp };
