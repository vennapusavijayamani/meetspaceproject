import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PlusCircle,
  Copy,
  Check,
  Video,
  Link as LinkIcon,
  Shield,
  Mail,
  Plus,
  X,
  AlertCircle,
} from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { meetingAPI } from '../services/api';

export default function CreateMeetingPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    title: `${user?.name || 'Team'}'s Meeting`,
    description: '',
    passcode: '',
    requiresApproval: false,
    allowGuestJoin: true,
  });
  const [emailInput, setEmailInput] = useState('');
  const [inviteEmails, setInviteEmails] = useState([]);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdMeeting, setCreatedMeeting] = useState(null);
  const [copiedField, setCopiedField] = useState('');

  const addEmails = (raw) => {
    const parts = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^\S+@\S+\.\S+$/.test(s));
    if (parts.length > 0) {
      setInviteEmails((prev) => Array.from(new Set([...prev, ...parts])));
      setEmailInput('');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.title.trim()) {
      setError('Please enter a meeting title.');
      return;
    }

    const pendingEmails = [...inviteEmails];
    if (emailInput.trim()) {
      emailInput
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^\S+@\S+\.\S+$/.test(s))
        .forEach((em) => {
          if (!pendingEmails.includes(em)) pendingEmails.push(em);
        });
    }

    setCreating(true);
    try {
      const { data } = await meetingAPI.create({
        title: form.title.trim(),
        description: form.description.trim(),
        passcode: form.passcode.trim(),
        requiresApproval: form.requiresApproval,
        allowGuestJoin: form.allowGuestJoin,
        startImmediately: true,
        inviteEmails: pendingEmails,
      });
      const originLink = `${window.location.origin}/join/${data.meeting.meetingId}`;
      setCreatedMeeting({
        ...data.meeting,
        shareLink: originLink,
        invitations: data.invitations || [],
      });
      setInviteEmails(pendingEmails);
      setEmailInput('');
      addToast('Meeting created! Share the ID or link with participants.', 'success');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create meeting.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      addToast(`${label} copied to clipboard!`, 'success');
      setTimeout(() => setCopiedField(''), 2000);
    } catch {
      addToast(text, 'info');
    }
  };

  return (
    <SidebarLayout>
      <div className="page-header">
        <div>
          <h1>Create a New Meeting</h1>
          <p>Configure your room details and generate a unique Meeting ID and invite link.</p>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: 18 }}>Meeting Details</h2>

          {error && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleCreate}>
            <div className="form-group">
              <label htmlFor="meeting-title" className="form-label">
                Meeting Title
              </label>
              <input
                id="meeting-title"
                type="text"
                className="form-input"
                placeholder="e.g., B.Tech Capstone Project Review"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="meeting-desc" className="form-label">
                Agenda / Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
              </label>
              <textarea
                id="meeting-desc"
                rows={3}
                className="form-textarea"
                placeholder="Brief agenda or notes for participants..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label htmlFor="meeting-passcode" className="form-label">
                Room Passcode <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
              </label>
              <input
                id="meeting-passcode"
                type="text"
                className="form-input"
                placeholder="Leave blank for open invite link"
                value={form.passcode}
                onChange={(e) => setForm({ ...form, passcode: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label htmlFor="create-invite-email" className="form-label">
                Send Email Invites <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="create-invite-email"
                  type="text"
                  className="form-input"
                  placeholder="teammate@example.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addEmails(emailInput);
                    }
                  }}
                />
                <button type="button" className="btn btn-secondary" onClick={() => addEmails(emailInput)}>
                  <Plus size={16} />
                  Add
                </button>
              </div>
              {inviteEmails.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {inviteEmails.map((em) => (
                    <span key={em} className="meeting-code-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Mail size={12} />
                      {em}
                      <button
                        type="button"
                        onClick={() => setInviteEmails((prev) => prev.filter((x) => x !== em))}
                        style={{ color: '#fca5a5', display: 'inline-flex' }}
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
                <span>Enable Waiting Room (Host must approve join requests)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={form.allowGuestJoin}
                  onChange={(e) => setForm({ ...form, allowGuestJoin: e.target.checked })}
                />
                <span>Allow guests without an account to join</span>
              </label>
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={creating} style={{ width: '100%' }}>
              <PlusCircle size={18} />
              {creating ? 'Generating Room...' : 'Generate Meeting Room'}
            </button>
          </form>
        </div>

        <div className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: 14 }}>Invitation & Launch</h2>

          {!createdMeeting ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem' }}>
              <p style={{ marginBottom: 18 }}>
                Once you generate a meeting, MeetSpace creates a cryptographically unique Meeting ID,
                prepares your Agora RTC channel, and persists the session in MongoDB.
              </p>
              <div className="alert alert-info" style={{ marginBottom: 0 }}>
                <Shield size={18} />
                <span>As the creator, you automatically receive Host moderation privileges.</span>
              </div>
            </div>
          ) : (
            <div className="animate-fade-in">
              <div className="alert alert-success">
                <Check size={18} />
                <span>Room &ldquo;{createdMeeting.title}&rdquo; is ready!</span>
              </div>

              <div className="share-box">
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  Meeting ID
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 16,
                  }}
                >
                  <code style={{ fontSize: '1.2rem', fontWeight: 700, color: '#c4b5fd' }}>
                    {createdMeeting.meetingId}
                  </code>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleCopy(createdMeeting.meetingId, 'Meeting ID')}
                  >
                    {copiedField === 'Meeting ID' ? <Check size={15} /> : <Copy size={15} />}
                    Copy ID
                  </button>
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  Shareable Invite Link
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.85rem',
                      color: 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {createdMeeting.shareLink}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleCopy(createdMeeting.shareLink, 'Invite Link')}
                  >
                    {copiedField === 'Invite Link' ? <Check size={15} /> : <LinkIcon size={15} />}
                    Copy Link
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, marginTop: 20 }}>
                <button
                  type="button"
                  onClick={() => navigate(`/meeting/${createdMeeting.meetingId}`)}
                  className="btn btn-primary btn-lg"
                  style={{ flex: 1 }}
                >
                  <Video size={18} />
                  Join Meeting Now
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </SidebarLayout>
  );
}
