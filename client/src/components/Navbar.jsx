import { Link, useNavigate } from 'react-router-dom';
import { Video, LogOut, LayoutDashboard, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand-logo">
          <span className="brand-icon">
            <Video size={19} />
          </span>
          <span>MeetSpace</span>
        </Link>

        <nav className="navbar-links">
          <a href="/#features">Features</a>
          <a href="/#how-it-works">How It Works</a>
          {isAuthenticated && <Link to="/dashboard">Dashboard</Link>}
        </nav>

        <div className="navbar-actions">
          {isAuthenticated ? (
            <>
              <Link to="/dashboard" className="btn btn-primary btn-sm">
                <LayoutDashboard size={15} />
                Dashboard
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-secondary btn-sm"
                title={`Logout (${user?.name})`}
              >
                <LogOut size={15} />
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">
                Sign In
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                <Sparkles size={14} />
                Get Started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
