import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Calendar,
  Clock,
  Users,
  MessageSquare,
  Copy,
  Eye,
  X,
  PlusCircle,
  CalendarPlus,
  Trash2,
  Edit3,
  Mail,
  Send,
} from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useToast } from '../components/Toast';
import { meetingAPI } from '../services/api';

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '< 1 min';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

function toDatetimeLocal(dateInput) {
  if (!dateInput) return '';
  const dt = new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export default function HistoryPage() {
  const { addToast } = useToast();
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selectedMeeting, setSelectedMeeting] = useState(null);
  const [selectedInvitations, setSelectedInvitations] = useState([]);
  const [editingMeeting, setEditingMeeting] = useState(null);
  const [editForm, setEditForm] = useState({
    title: '',
    scheduledAt: '',
    durationMinutes: 60,
    description: '',
    passcode: '',
    requiresApproval: false,
    allowGuestJoin: true,
  });
  const [inviteEmailInput, setInviteEmailInput] = useState('');
  const [sendingInvites, setSendingInvites] = useState(false);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await meetingAPI.getHistory({
        search,
        role: roleFilter,
        status: statusFilter,
      });
      setMeetings(data.meetings || []);
    } catch {
      addToast('Failed to load meeting history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, addToast]);

  useEffect(() => {
    const timer = setTimeout(fetchHistory, 220);
    return () => clearTimeout(timer);
  }, [fetchHistory]);

  const openDetails = async (m) => {
    setSelectedMeeting(m);
    setSelectedInvitations([]);
    try {
      const { data } = await meetingAPI.getById(m.meetingId);
      setSelectedInvitations(data.invitations || []);
    } catch {
      // Ignore
    }
  };

  const openEditModal = (m) => {
    setEditingMeeting(m);
    setEditForm({
      title: m.title,
      scheduledAt: toDatetimeLocal(m.scheduledAt || m.startedAt),
      durationMinutes: m.durationMinutes || 60,
      description: m.description || '',
      passcode: m.passcode || '',
      requiresApproval: Boolean(m.requiresApproval),
      allowGuestJoin: m.allowGuestJoin !== false,
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingMeeting) return;
    try {
      await meetingAPI.update(editingMeeting.meetingId, {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        durationMinutes: Number(editForm.durationMinutes) || 60,
        scheduledAt: editForm.scheduledAt ? new Date(editForm.scheduledAt).toISOString() : undefined,
        passcode: editForm.passcode.trim(),
        requiresApproval: Boolean(editForm.requiresApproval),
        allowGuestJoin: Boolean(editForm.allowGuestJoin),
      });
      addToast('Meeting updated successfully.', 'success');
      setEditingMeeting(null);
      fetchHistory();
    } catch (err) {
      addToast(err.response?.data?.message || 'Could not update meeting.', 'error');
    }
  };

  const handleDelete = async (m) => {
    try {
      await meetingAPI.remove(m.meetingId);
      addToast(`Deleted meeting "${m.title}".`, 'success');
      if (selectedMeeting?.meetingId === m.meetingId) setSelectedMeeting(null);
      fetchHistory();
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to delete meeting.', 'error');
    }
  };

  const handleSendMoreInvites = async (e) => {
    e.preventDefault();
    if (!selectedMeeting || !inviteEmailInput.trim()) return;
    const emails = inviteEmailInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    setSendingInvites(true);
    try {
      const { data } = await meetingAPI.sendInvitations(selectedMeeting.meetingId, emails);
      addToast(data.message || 'Invitations sent!', 'success');
      setInviteEmailInput('');
      setSelectedInvitations((prev) => [...data.invitations, ...prev]);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to send invitations.', 'error');
    } finally {
      setSendingInvites(false);
    }
  };

  const copyMeetingLink = async (meetingId) => {
    const link = `${window.location.origin}/join/${meetingId}`;
    try {
      await navigator.clipboard.writeText(link);
      addToast('Invite link copied!', 'success');
    } catch {
      addToast(`Invite link: ${link}`, 'info');
    }
  };

  return (
    <SidebarLayout>
      <div className="page-header">
        <div>
          <h1>Meeting History &amp; Schedule</h1>
          <p>Manage upcoming scheduled sessions, active rooms, and completed meetings.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link to="/schedule-meeting" className="btn btn-secondary btn-sm">
            <CalendarPlus size={16} />
            Schedule
          </Link>
          <Link to="/create-meeting" className="btn btn-primary btn-sm">
            <PlusCircle size={16} />
            New Meeting
          </Link>
        </div>
      </div>

      <div
        className="card"
        style={{
          padding: 16,
          marginBottom: 20,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: 38 }}
            placeholder="Search by meeting title, ID, or host..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 150 }}
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
        >
          <option value="all">All Roles</option>
          <option value="hosted">Hosted by Me</option>
          <option value="joined">Joined by Me</option>
        </select>

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 165 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Meetings</option>
          <option value="scheduled">Upcoming (Scheduled)</option>
          <option value="active">Active Now</option>
          <option value="ended">Completed</option>
        </select>
      </div>

      {loading ? (
        <div className="card" style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading meeting records...
        </div>
      ) : meetings.length === 0 ? (
        <div className="card" style={{ padding: 40, textAlign: 'center' }}>
          <p style={{ color: 'var(--text-secondary)' }}>
            No meetings match your current filter.
          </p>
        </div>
      ) : (
        <div className="meeting-list">
          {meetings.map((m) => (
            <div key={m.id} className="card meeting-row">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.05rem', color: 'var(--text-main)' }}>{m.title}</strong>
                  <span
                    className={`badge ${
                      m.status === 'ended' ? 'badge-ended' : 'badge-active'
                    }`}
                  >
                    {m.status === 'scheduled' ? 'Upcoming' : m.status === 'active' ? 'Active' : 'Completed'}
                  </span>
                  {m.isHost && <span className="badge badge-host">Host</span>}
                </div>

                <div className="meeting-row-meta">
                  <span className="meeting-code-pill">{m.meetingId}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Calendar size={14} />
                    {new Date(m.scheduledAt || m.startedAt || m.createdAt).toLocaleString()}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={14} />
                    {m.status === 'ended'
                      ? formatDuration(m.durationSeconds)
                      : m.status === 'scheduled'
                      ? `${m.durationMinutes || 60}m planned`
                      : 'Ongoing'}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Users size={14} />
                    {m.participantCount} participants
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <MessageSquare size={14} />
                    {m.messageCount || 0} messages
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyMeetingLink(m.meetingId)}
                  title="Copy Invite Link"
                >
                  <Copy size={14} />
                  Invite Link
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openDetails(m)}
                >
                  <Eye size={14} />
                  Details
                </button>
                {m.isHost && (
                  <>
                    {m.status !== 'ended' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openEditModal(m)}
                        title="Edit Meeting"
                      >
                        <Edit3 size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDelete(m)}
                      title="Delete Meeting"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
                {m.status !== 'ended' && (
                  <Link to={`/join/${m.meetingId}`} className="btn btn-primary btn-sm">
                    {m.status === 'scheduled' ? 'Start / Join' : 'Rejoin'}
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedMeeting && (
        <div className="modal-backdrop" onClick={() => setSelectedMeeting(null)}>
          <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3>{selectedMeeting.title}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedMeeting(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                fontSize: '0.9rem',
                color: 'var(--text-secondary)',
                marginBottom: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div><strong>Meeting ID:</strong> <span className="meeting-code-pill">{selectedMeeting.meetingId}</span></div>
              <div><strong>Host:</strong> {selectedMeeting.hostName}</div>
              <div><strong>Status:</strong> {selectedMeeting.status}</div>
              {selectedMeeting.scheduledAt && (
                <div><strong>Scheduled For:</strong> {new Date(selectedMeeting.scheduledAt).toLocaleString()}</div>
              )}
              <div><strong>Started:</strong> {new Date(selectedMeeting.startedAt).toLocaleString()}</div>
              {selectedMeeting.endedAt && (
                <div><strong>Ended:</strong> {new Date(selectedMeeting.endedAt).toLocaleString()}</div>
              )}
              <div>
                <strong>Duration:</strong>{' '}
                {selectedMeeting.status === 'ended'
                  ? formatDuration(selectedMeeting.durationSeconds)
                  : `${selectedMeeting.durationMinutes || 60}m planned`}
              </div>
            </div>

            {selectedMeeting.isHost && selectedMeeting.status !== 'ended' && (
              <form onSubmit={handleSendMoreInvites} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Invite more emails (comma separated)..."
                  value={inviteEmailInput}
                  onChange={(e) => setInviteEmailInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={sendingInvites}>
                  <Send size={14} />
                  Invite
                </button>
              </form>
            )}

            {selectedInvitations.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <h4 style={{ fontSize: '0.92rem', marginBottom: 8 }}>
                  Email Invitations ({selectedInvitations.length})
                </h4>
                <div style={{ maxHeight: 110, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {selectedInvitations.map((inv) => (
                    <div
                      key={inv.id}
                      style={{
                        padding: '7px 10px',
                        borderRadius: 8,
                        background: 'rgba(30, 41, 75, 0.45)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.82rem',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Mail size={13} />
                        {inv.email}
                      </span>
                      <span className={`badge ${inv.status === 'sent' ? 'badge-active' : 'badge-ended'}`}>
                        {inv.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <h4 style={{ fontSize: '0.95rem', marginBottom: 10 }}>
              Participants ({selectedMeeting.participants?.length || 0})
            </h4>
            <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(selectedMeeting.participants || []).map((p, idx) => (
                <div
                  key={`${p.user || p.guestId || idx}`}
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'rgba(30, 41, 75, 0.58)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.85rem',
                  }}
                >
                  <span>
                    <strong>{p.name}</strong> ({p.role})
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {new Date(p.joinedAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {editingMeeting && (
        <div className="modal-backdrop" onClick={() => setEditingMeeting(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3>Manage Meeting</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingMeeting(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="form-group">
                <label className="form-label">Meeting Title</label>
                <input
                  type="text"
                  className="form-input"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Scheduled Date &amp; Time</label>
                <input
                  type="datetime-local"
                  className="form-input"
                  value={editForm.scheduledAt}
                  onChange={(e) => setEditForm({ ...editForm, scheduledAt: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Duration (minutes)</label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  className="form-input"
                  value={editForm.durationMinutes}
                  onChange={(e) => setEditForm({ ...editForm, durationMinutes: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Agenda</label>
                <textarea
                  rows={2}
                  className="form-textarea"
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Passcode (optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Leave blank for open link"
                  value={editForm.passcode}
                  onChange={(e) => setEditForm({ ...editForm, passcode: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
                  <input
                    type="checkbox"
                    checked={editForm.requiresApproval}
                    onChange={(e) => setEditForm({ ...editForm, requiresApproval: e.target.checked })}
                  />
                  Require host approval for registered participants
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
                  <input
                    type="checkbox"
                    checked={editForm.allowGuestJoin}
                    onChange={(e) => setEditForm({ ...editForm, allowGuestJoin: e.target.checked })}
                  />
                  Allow guest participation (with host approval)
                </label>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                  Save Changes
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingMeeting(null)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </SidebarLayout>
  );
}
