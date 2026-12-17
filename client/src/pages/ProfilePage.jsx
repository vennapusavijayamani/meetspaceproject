import { useEffect, useState } from 'react';
import { Save, KeyRound, AlertCircle, CheckCircle2 } from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { userAPI } from '../services/api';

const COLOR_OPTIONS = [
  '#6366f1',
  '#3b82f6',
  '#0ea5e9',
  '#7c3aed',
  '#9333ea',
  '#db2777',
  '#10b981',
];

export default function ProfilePage() {
  const { user, updateUserState } = useAuth();
  const { addToast } = useToast();

  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    roleTitle: user?.roleTitle || '',
    bio: user?.bio || '',
    avatarColor: user?.avatarColor || '#6366f1',
  });
  const [stats, setStats] = useState({ meetingsHosted: 0, meetingsJoined: 0, totalMinutes: 0 });
  const [savingProfile, setSavingProfile] = useState(false);

  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    userAPI
      .getProfile()
      .then(({ data }) => {
        setStats(data.stats);
        setProfileForm({
          name: data.user.name || '',
          roleTitle: data.user.roleTitle || '',
          bio: data.user.bio || '',
          avatarColor: data.user.avatarColor || '#6366f1',
        });
      })
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (profileForm.name.trim().length < 2) {
      addToast('Name must be at least 2 characters.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const { data } = await userAPI.updateProfile(profileForm);
      updateUserState(data.user);
      addToast('Profile updated successfully.', 'success');
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');

    if (pwForm.newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmNewPassword) {
      setPwError('New passwords do not match.');
      return;
    }

    setSavingPw(true);
    try {
      const { data } = await userAPI.changePassword(pwForm);
      setPwSuccess(data.message);
      setPwForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
      addToast('Password updated!', 'success');
    } catch (err) {
      setPwError(err.response?.data?.message || 'Could not update password.');
    } finally {
      setSavingPw(false);
    }
  };

  const initials = (profileForm.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SidebarLayout>
      <div className="page-header">
        <div>
          <h1>User Profile</h1>
          <p>Manage your MeetSpace identity, avatar appearance, and security settings.</p>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card" style={{ padding: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 26 }}>
            <span
              className="avatar"
              style={{
                width: 72,
                height: 72,
                fontSize: '1.45rem',
                backgroundColor: profileForm.avatarColor,
                boxShadow: '0 0 0 4px rgba(139, 92, 246, 0.25)',
              }}
            >
              {initials}
            </span>
            <div>
              <h2 style={{ fontSize: '1.25rem' }}>{profileForm.name}</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{user?.email}</p>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  marginTop: 8,
                  fontSize: '0.8rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <span className="meeting-code-pill">{stats.meetingsHosted} hosted</span>
                <span className="meeting-code-pill">{stats.meetingsJoined} joined</span>
                <span className="meeting-code-pill">{stats.totalMinutes}m total</span>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile}>
            <div className="form-group">
              <label htmlFor="prof-name" className="form-label">Full Name</label>
              <input
                id="prof-name"
                type="text"
                className="form-input"
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="prof-role" className="form-label">Role / Designation</label>
              <input
                id="prof-role"
                type="text"
                className="form-input"
                value={profileForm.roleTitle}
                onChange={(e) => setProfileForm({ ...profileForm, roleTitle: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label htmlFor="prof-bio" className="form-label">Bio</label>
              <textarea
                id="prof-bio"
                rows={3}
                className="form-textarea"
                placeholder="Tell teammates about your role or department..."
                value={profileForm.bio}
                onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
              />
            </div>

            <div className="form-group">
              <span className="form-label">Avatar Accent Color</span>
              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                {COLOR_OPTIONS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setProfileForm({ ...profileForm, avatarColor: color })}
                    aria-label={`Select color ${color}`}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      backgroundColor: color,
                      border:
                        profileForm.avatarColor === color
                          ? '3px solid #ffffff'
                          : '2px solid rgba(255,255,255,0.16)',
                      boxShadow:
                        profileForm.avatarColor === color
                          ? '0 0 0 3px rgba(139, 92, 246, 0.5)'
                          : 'none',
                    }}
                  />
                ))}
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={savingProfile}>
              <Save size={17} />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        <div className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: 16 }}>Security & Password</h2>

          {pwError && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{pwError}</span>
            </div>
          )}

          {pwSuccess && (
            <div className="alert alert-success">
              <CheckCircle2 size={18} />
              <span>{pwSuccess}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword}>
            <div className="form-group">
              <label htmlFor="pw-current" className="form-label">Current Password</label>
              <input
                id="pw-current"
                type="password"
                className="form-input"
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="pw-new" className="form-label">New Password</label>
              <input
                id="pw-new"
                type="password"
                className="form-input"
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="pw-confirm" className="form-label">Confirm New Password</label>
              <input
                id="pw-confirm"
                type="password"
                className="form-input"
                value={pwForm.confirmNewPassword}
                onChange={(e) => setPwForm({ ...pwForm, confirmNewPassword: e.target.value })}
                required
              />
            </div>

            <button type="submit" className="btn btn-secondary" disabled={savingPw}>
              <KeyRound size={17} />
              {savingPw ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </SidebarLayout>
  );
}
