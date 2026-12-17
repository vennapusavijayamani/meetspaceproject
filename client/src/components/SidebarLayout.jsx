import { useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import {
  Video,
  LayoutDashboard,
  PlusCircle,
  CalendarPlus,
  LogIn,
  History,
  User,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function SidebarLayout({ children }) {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initials = (user?.name || 'G')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navItems = isAuthenticated
    ? [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/create-meeting', label: 'Create Meeting', icon: PlusCircle },
        { to: '/schedule-meeting', label: 'Schedule Meeting', icon: CalendarPlus },
        { to: '/join', label: 'Join Meeting', icon: LogIn },
        { to: '/history', label: 'Meeting History', icon: History },
        { to: '/profile', label: 'User Profile', icon: User },
      ]
    : [
        { to: '/join', label: 'Join as Guest', icon: LogIn },
        { to: '/login', label: 'Sign In', icon: User },
        { to: '/register', label: 'Create Account', icon: PlusCircle },
      ];

  return (
    <div className="app-shell">
      {mobileOpen && (
        <div
          className="sidebar-backdrop mobile-open"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`app-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Link to="/" className="brand-logo">
            <span className="brand-icon">
              <Video size={19} />
            </span>
            <span>MeetSpace</span>
          </Link>
          {mobileOpen && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="btn btn-ghost btn-sm"
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="sidebar-section-label">{isAuthenticated ? 'Workspace' : 'Guest Access'}</div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {isAuthenticated && (
          <div className="sidebar-user">
            <Link
              to="/profile"
              onClick={() => setMobileOpen(false)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}
            >
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <span
                  className="avatar"
                  style={{
                    width: 38,
                    height: 38,
                    fontSize: '0.82rem',
                    backgroundColor: user?.avatarColor || '#6366f1',
                  }}
                >
                  {initials}
                </span>
                <span
                  style={{
                    position: 'absolute',
                    right: 0,
                    bottom: 0,
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: 'var(--success)',
                    border: '2px solid #090e1f',
                  }}
                />
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: '0.875rem',
                    color: 'var(--text-main)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {user?.name}
                </div>
                <div
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {user?.email}
                </div>
              </div>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="btn btn-ghost btn-sm"
              title="Logout"
              aria-label="Logout"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="btn btn-secondary btn-sm"
            aria-label="Open menu"
          >
            <Menu size={18} />
          </button>
          <Link to="/" className="brand-logo">
            <span className="brand-icon" style={{ width: 32, height: 32, borderRadius: 9 }}>
              <Video size={17} />
            </span>
            <span>MeetSpace</span>
          </Link>
          {isAuthenticated ? (
            <button type="button" onClick={handleLogout} className="btn btn-ghost btn-sm">
              <LogOut size={17} />
            </button>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">
              Sign In
            </Link>
          )}
        </header>

        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}
