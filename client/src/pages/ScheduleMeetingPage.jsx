import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  CalendarPlus,
  Copy,
  Check,
  Mail,
  Plus,
  X,
  Video,
  Link as LinkIcon,
  Shield,
  Clock,
  AlertCircle,
} from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { meetingAPI } from '../services/api';

function getDefaultScheduleValue() {
  const dt = new Date(Date.now() + 60 * 60 * 1000);
  dt.setMinutes(0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export default function ScheduleMeetingPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    title: `${user?.name || 'Team'}'s Scheduled Meeting`,
    description: '',
    scheduledAt: getDefaultScheduleValue(),
    durationMinutes: 60,
    passcode: '',
    requiresApproval: false,
    allowGuestJoin: true,
  });

  const [emailInput, setEmailInput] = useState('');
  const [inviteEmails, setInviteEmails] = useState([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [scheduledResult, setScheduledResult] = useState(null);
  const [copiedField, setCopiedField] = useState('');

  const addEmailsFromText = (raw) => {
    const parts = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;

    const valid = [];
    const invalid = [];
    for (const email of parts) {
      if (/^\S+@\S+\.\S+$/.test(email)) {
        if (!inviteEmails.includes(email) && !valid.includes(email)) {
          valid.push(email);
        }
      } else {
        invalid.push(email);
      }
    }
    if (invalid.length > 0) {
      addToast(`Invalid email skipped: ${invalid[0]}`, 'error');
    }
    if (valid.length > 0) {
      setInviteEmails((prev) => [...prev, ...valid]);
      setEmailInput('');
    }
  };

  const removeEmail = (email) => {
    setInviteEmails((prev) => prev.filter((item) => item !== email));
  };

  const handleSchedule = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.title.trim()) {
      setError('Please enter a meeting title.');
      return;
    }
    if (!form.scheduledAt) {
      setError('Please select a date and time for the meeting.');
      return;
    }

    // Include any typed email that wasn't explicitly added via button yet
    const pendingEmails = [...inviteEmails];
    if (emailInput.trim()) {
      const candidates = emailInput
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^\S+@\S+\.\S+$/.test(s));
      candidates.forEach((c) => {
        if (!pendingEmails.includes(c)) pendingEmails.push(c);
      });
    }

    setSubmitting(true);
    try {
      const { data } = await meetingAPI.create({
        title: form.title.trim(),
        description: form.description.trim(),
        meetingType: 'scheduled',
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        durationMinutes: Number(form.durationMinutes) || 60,
        passcode: form.passcode.trim(),
        requiresApproval: form.requiresApproval,
        allowGuestJoin: form.allowGuestJoin,
        startImmediately: false,
        inviteEmails: pendingEmails,
      });
      const originLink = `${window.location.origin}/join/${data.meeting.meetingId}`;
      setScheduledResult({
        ...data.meeting,
        shareLink: originLink,
        invitations: data.invitations || [],
      });
      setInviteEmails(pendingEmails);
      setEmailInput('');
      addToast('Meeting scheduled and invitations processed!', 'success');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to schedule meeting.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      addToast(`${label} copied!`, 'success');
      setTimeout(() => setCopiedField(''), 2000);
    } catch {
      addToast(text, 'info');
    }
  };

  return (
    <SidebarLayout>
      <div className="page-header">
        <div>
          <h1>Schedule a Meeting</h1>
          <p>Plan a future video conference, configure access rules, and email participant invites.</p>
        </div>
        <Link to="/history" className="btn btn-secondary btn-sm">
          View Scheduled Meetings
        </Link>
      </div>

      <div className="two-col-grid">
        <div className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: 18 }}>Schedule & Invitations</h2>

          {error && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSchedule}>
            <div className="form-group">
              <label htmlFor="sched-title" className="form-label">
                Meeting Title
              </label>
              <input
                id="sched-title"
                type="text"
                className="form-input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.7fr', gap: 14 }}>
              <div className="form-group">
                <label htmlFor="sched-dt" className="form-label">
                  Date & Time
                </label>
                <input
                  id="sched-dt"
                  type="datetime-local"
                  className="form-input"
                  value={form.scheduledAt}
                  onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="sched-dur" className="form-label">
                  Duration
                </label>
                <select
                  id="sched-dur"
                  className="form-select"
                  value={form.durationMinutes}
                  onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={60}>1 hour</option>
                  <option value={90}>1.5 hours</option>
                  <option value={120}>2 hours</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="sched-desc" className="form-label">
                Agenda / Notes <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
              </label>
              <textarea
                id="sched-desc"
                rows={2}
                className="form-textarea"
                placeholder="Topics to cover..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label htmlFor="sched-pass" className="form-label">
                Passcode <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
              </label>
              <input
                id="sched-pass"
                type="text"
                className="form-input"
                placeholder="Leave blank for open link"
                value={form.passcode}
                onChange={(e) => setForm({ ...form, passcode: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label htmlFor="sched-invite" className="form-label">
                Invite Participants by Email
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="sched-invite"
                  type="text"
                  className="form-input"
                  placeholder="Enter email(s), e.g. alice@team.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addEmailsFromText(emailInput);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => addEmailsFromText(emailInput)}
                >
                  <Plus size={16} />
                  Add
                </button>
              </div>
              {inviteEmails.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {inviteEmails.map((email) => (
                    <span
                      key={email}
                      className="meeting-code-pill"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      <Mail size={12} />
                      {email}
                      <button
                        type="button"
                        onClick={() => removeEmail(email)}
                        style={{ color: '#fca5a5', display: 'inline-flex' }}
                        aria-label={`Remove ${email}`}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                padding: 14,
                borderRadius: 12,
                background: 'rgba(30, 41, 75, 0.4)',
                border: '1px solid var(--border)',
                marginBottom: 20,
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={form.requiresApproval}
                  onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked })}
                />
                <span>Require host approval (Waiting Room) before participants enter</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={form.allowGuestJoin}
                  onChange={(e) => setForm({ ...form, allowGuestJoin: e.target.checked })}
                />
                <span>Allow guests to join via link without registering</span>
              </label>
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting} style={{ width: '100%' }}>
              <CalendarPlus size={18} />
              {submitting ? 'Scheduling Meeting...' : 'Schedule Meeting & Send Invites'}
            </button>
          </form>
        </div>

        <div className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: 14 }}>Schedule Confirmation</h2>

          {!scheduledResult ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p>
                Scheduled meetings appear in your Dashboard and Meeting History under{' '}
                <strong>Upcoming Meetings</strong>.
              </p>
              <div className="alert alert-info" style={{ marginBottom: 0 }}>
                <Shield size={18} />
                <span>
                  Invited participants receive the Meeting ID, scheduled time, and direct one-click join URL.
                </span>
              </div>
            </div>
          ) : (
            <div className="animate-fade-in">
              <div className="alert alert-success">
                <Check size={18} />
                <span>&ldquo;{scheduledResult.title}&rdquo; has been scheduled!</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: 12 }}>
                <Clock size={16} color="#a78bfa" />
                <span>{new Date(scheduledResult.scheduledAt).toLocaleString()} ({scheduledResult.durationMinutes} min)</span>
              </div>

              <div className="share-box">
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  Meeting ID
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
                  <code style={{ fontSize: '1.15rem', fontWeight: 700, color: '#c4b5fd' }}>
                    {scheduledResult.meetingId}
                  </code>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleCopy(scheduledResult.meetingId, 'Meeting ID')}
                  >
                    {copiedField === 'Meeting ID' ? <Check size={15} /> : <Copy size={15} />}
                    Copy ID
                  </button>
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  Shareable Join Link
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {scheduledResult.shareLink}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleCopy(scheduledResult.shareLink, 'Invite Link')}
                  >
                    {copiedField === 'Invite Link' ? <Check size={15} /> : <LinkIcon size={15} />}
                    Copy Link
                  </button>
                </div>
              </div>

              {scheduledResult.invitations.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <h4 style={{ fontSize: '0.9rem', marginBottom: 8 }}>Email Invitations</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {scheduledResult.invitations.map((inv) => (
                      <div
                        key={inv.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 12px',
                          borderRadius: 10,
                          background: 'rgba(30, 41, 75, 0.5)',
                          fontSize: '0.84rem',
                        }}
                      >
                        <span>{inv.email}</span>
                        <span className={`badge ${inv.status === 'sent' ? 'badge-active' : 'badge-ended'}`}>
                          {inv.status === 'sent' ? 'Sent' : 'Failed'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  onClick={() => navigate(`/meeting/${scheduledResult.meetingId}`)}
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                >
                  <Video size={17} />
                  Start Room Early
                </button>
                <Link to="/history" className="btn btn-secondary">
                  Manage in History
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </SidebarLayout>
  );
}
