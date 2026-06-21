import { useNavigate } from 'react-router-dom';
import { logout } from '../api';
import { useAuth } from '../auth';

// A protected portal page (user OR admin). RequireAuth guarantees we're
// authenticated before this renders, so auth.data.user is present.
export default function Portal({ portal }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const { user } = auth.data;
  const label = portal === 'admin' ? 'Admin portal' : 'User portal';

  async function onLogout() {
    await logout(); // axios -> destroys server session
    await auth.refresh(); // re-fetch /api/me (now anonymous)
    navigate(portal === 'admin' ? '/admin/login' : '/', { replace: true });
  }

  return (
    <div className="card">
      <h1>{label}</h1>
      <p className="muted">Welcome{user.name ? `, ${user.name}` : ''}.</p>
      <dl>
        <dt>Email</dt>
        <dd>{user.email}</dd>
        <dt>Name</dt>
        <dd>{user.name || '—'}</dd>
        <dt>Tenant</dt>
        <dd>{user.tenant || '—'}</dd>
        <dt>Last login</dt>
        <dd>{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : '—'}</dd>
      </dl>
      <button onClick={onLogout}>Log out</button>
    </div>
  );
}
