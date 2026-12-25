import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';

// Only renders child routes for logged-in users.
// This is a UX convenience; the server still enforces authorization.
export default function ProtectedRoute() {
  const { user, loading, loggedOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return <p className="status-message">Loading…</p>;
  }

  if (!user) {
    // After an explicit logout nobody should be sent back to the page they just left.
    return (
      <Navigate
        to="/login"
        replace
        state={loggedOut ? undefined : { from: location }}
      />
    );
  }

  return <Outlet />;
}
