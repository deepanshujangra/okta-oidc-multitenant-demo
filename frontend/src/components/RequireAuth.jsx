import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth';

// Route guard. Waits for /api/me, then:
//   - not authenticated      -> bounce to this portal's login page
//   - authenticated elsewhere-> send them to THEIR portal (keeps nav coherent)
//   - authenticated here      -> render the page
//
// NOTE: this is UI routing, not authorization. The backend decides `portal`
// from the login page the user started on; it does NOT verify an admin role.
// Real gating would check an Okta group claim server-side (see backend TODO).
export default function RequireAuth({ portal, children }) {
  const auth = useAuth();

  if (auth.loading) return <p className="muted">Loading…</p>;

  if (!auth.data?.authenticated) {
    return <Navigate to={portal === 'admin' ? '/admin/login' : '/'} replace />;
  }

  if (auth.data.portal !== portal) {
    return <Navigate to={auth.data.portal === 'admin' ? '/admin' : '/dashboard'} replace />;
  }

  return children;
}
