import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <strong className="app-title">Interactive Data Analysis</strong>

        <nav className="app-nav" aria-label="Main navigation">
          <NavLink to="/" end>
            Datasets
          </NavLink>
          <NavLink to="/analyses">Saved analyses</NavLink>
          <NavLink to="/benchmark">WRK benchmark</NavLink>
        </nav>

        <div className="app-user">
          <span>
            {user.username} <span className="role-badge">{user.role}</span>
          </span>
          <button type="button" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
