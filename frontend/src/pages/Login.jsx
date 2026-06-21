import { useState } from 'react';
import { useSearchParams, Navigate, Link } from 'react-router-dom';
import { startLogin } from '../api';
import { useAuth } from '../auth';

// Login page for ONE portal. `portal` is 'user' or 'admin' — it decides where
// the backend lands the browser after a successful SSO, and which label shows.
export default function Login({ portal }) {
  const auth = useAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  // Error can come from a failed callback redirect (?error=...) or a failed
  // login-start request.
  const [error, setError] = useState(params.get('error') || '');
  const [busy, setBusy] = useState(false);

  // Already logged in? Skip the login page and go to that user's portal.
  if (!auth.loading && auth.data?.authenticated) {
    return <Navigate to={auth.data.portal === 'admin' ? '/admin' : '/dashboard'} replace />;
  }

  const label = portal === 'admin' ? 'Admin portal' : 'User portal';

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      // axios -> backend returns the Okta authorization URL...
      const url = await startLogin(email.trim(), portal);
      // ...then the BROWSER navigates to Okta (this is the part axios can't do).
      window.location.assign(url);
    } catch (err) {
      setBusy(false);
      setError(err.response?.data?.error || 'Could not start login. Try again.');
    }
  }

  return (
    <div className="card">
      <h1>{label} sign in</h1>
      <p className="muted">
        Enter your work email. We'll route you to your company's identity provider.
      </p>
      {error && <p className="err">{error}</p>}
      <form onSubmit={onSubmit}>
        <label htmlFor="email">Work email</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@acme.com"
          required
          autoFocus
        />
        <button type="submit" disabled={busy}>
          {busy ? 'Redirecting…' : 'Continue'}
        </button>
      </form>
      <p className="muted" style={{ marginTop: '1rem' }}>
        {portal === 'admin' ? (
          <Link to="/">← User sign in</Link>
        ) : (
          <Link to="/admin/login">Admin sign in →</Link>
        )}
      </p>
    </div>
  );
}
