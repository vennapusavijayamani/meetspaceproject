import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Video,
  PlusCircle,
  CalendarPlus,
  LogIn,
  Clock,
  Users,
  Calendar,
  Copy,
  ArrowRight,
  History,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { meetingAPI, userAPI, extractMeetingIdFromInput } from '../services/api';

export default function DashboardPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [joinInput, setJoinInput] = useState('');
  const [upcomingMeetings, setUpcomingMeetings] = useState([]);
  const [previousMeetings, setPreviousMeetings] = useState([]);
  const [stats, setStats] = useState({ meetingsHosted: 0, meetingsJoined: 0, totalMinutes: 0 });
  const [creatingInstant, setCreatingInstant] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      try {
        const [profileRes, historyRes] = await Promise.all([
          userAPI.getProfile(),
          meetingAPI.getHistory(),
        ]);
        if (!active) return;
        setStats(profileRes.data.stats);
        const all = historyRes.data.meetings || [];
        setUpcomingMeetings(all.filter((m) => m.status === 'scheduled' || m.status === 'active').slice(0, 4));
        setPreviousMeetings(all.filter((m) => m.status === 'ended').slice(0, 4));
      } catch {
        // Non-blocking
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const handleInstantMeeting = async () => {
    setCreatingInstant(true);
    try {
      const { data } = await meetingAPI.create({
        title: `${user?.name}'s Instant Meeting`,
        startImmediately: true,
      });
      addToast('Instant meeting room created!', 'success');
      navigate(`/meeting/${data.meeting.meetingId}`);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to start instant meeting.', 'error');
    } finally {
      setCreatingInstant(false);
    }
  };

  const handleQuickJoin = (e) => {
    e.preventDefault();
    const id = extractMeetingIdFromInput(joinInput);
    if (!id) {
      addToast('Please enter a valid Meeting ID or link.', 'error');
      return;
    }
    navigate(`/join/${id}`);
  };

  const copyLink = async (meetingId) => {
    const link = `${window.location.origin}/join/${meetingId}`;
    try {
      await navigator.clipboard.writeText(link);
      addToast('Invite link copied to clipboard!', 'success');
    } catch {
      addToast(`Invite link: ${link}`, 'info');
    }
  };

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SidebarLayout>
      <div className="card welcome-banner">
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#c4b5fd',
              marginBottom: 8,
            }}
          >
            <Sparkles size={14} />
            <span>{todayFormatted}</span>
          </div>
          <h1 style={{ fontSize: 'clamp(1.55rem, 2.6vw, 2rem)', marginBottom: 4 }}>
            Welcome back, <span className="hero-gradient">{user?.name?.split(' ')[0]}</span>
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
            Start an instant Agora HD conference, schedule upcoming sessions, or join by Meeting ID.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <Link to="/schedule-meeting" className="btn btn-secondary">
            <CalendarPlus size={18} />
            Schedule Meeting
          </Link>
          <Link to="/create-meeting" className="btn btn-primary">
            <PlusCircle size={18} />
            Create Meeting
          </Link>
        </div>
      </div>

      <div className="action-cards-grid">
        <div className="card action-card action-card-primary">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <Video size={24} />
              <h2 style={{ fontSize: '1.3rem' }}>Instant & Scheduled Meetings</h2>
            </div>
            <p style={{ fontSize: '0.94rem' }}>
              Launch a live Agora RTC video conference immediately or schedule one with email invitations.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={handleInstantMeeting}
              disabled={creatingInstant}
              className="btn btn-white-glass"
            >
              <Video size={17} />
              {creatingInstant ? 'Creating...' : 'Start Instant Meeting'}
            </button>
            <Link to="/schedule-meeting" className="btn btn-translucent">
              <CalendarPlus size={17} />
              Schedule Later
            </Link>
          </div>
        </div>

        <div className="card action-card">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <LogIn size={23} color="#a78bfa" />
              <h2 style={{ fontSize: '1.3rem' }}>Join a Meeting</h2>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem' }}>
              Paste a Meeting ID (e.g. <code>abc-defg-hij</code>) or invite URL to test camera &amp; mic and join.
            </p>
          </div>

          <form onSubmit={handleQuickJoin} style={{ display: 'flex', gap: 10 }}>
            <input
              type="text"
              className="form-input"
              placeholder="Meeting ID or invite link"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              Join
              <ArrowRight size={16} />
            </button>
          </form>
        </div>
      </div>

      <div className="stats-grid">
        <div className="card stat-card">
          <div className="stat-icon" style={{ background: 'rgba(99, 102, 241, 0.16)', color: '#a5b4fc' }}>
            <Video size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.meetingsHosted}</div>
            <div className="stat-label">Meetings Hosted</div>
          </div>
        </div>

        <div className="card stat-card">
          <div className="stat-icon" style={{ background: 'rgba(56, 189, 248, 0.16)', color: '#7dd3fc' }}>
            <Users size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.meetingsJoined}</div>
            <div className="stat-label">Meetings Joined</div>
          </div>
        </div>

        <div className="card stat-card">
          <div className="stat-icon" style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#6ee7b7' }}>
            <Clock size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.totalMinutes} min</div>
            <div className="stat-label">Total Meeting Time</div>
          </div>
        </div>
      </div>

      <div className="two-col-grid" style={{ marginBottom: 26 }}>
        {/* Upcoming Meetings */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 style={{ fontSize: '1.2rem' }}>Upcoming &amp; Active Meetings</h2>
            <Link to="/schedule-meeting" className="btn btn-ghost btn-sm">
              <CalendarPlus size={15} />
              Schedule
            </Link>
          </div>

          {loading ? (
            <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading upcoming meetings...
            </div>
          ) : upcomingMeetings.length === 0 ? (
            <div className="card" style={{ padding: 26, textAlign: 'center' }}>
              <p style={{ color: 'var(--text-secondary)', marginBottom: 14 }}>
                No upcoming scheduled or active meetings.
              </p>
              <Link to="/schedule-meeting" className="btn btn-secondary btn-sm">
                Schedule a Meeting
              </Link>
            </div>
          ) : (
            <div className="meeting-list">
              {upcomingMeetings.map((m) => (
                <div key={m.id} className="card meeting-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>{m.title}</strong>
                      <span className="badge badge-active">
                        {m.status === 'scheduled' ? 'Scheduled' : 'Active'}
                      </span>
                    </div>
                    <div className="meeting-row-meta">
                      <span className="meeting-code-pill">{m.meetingId}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Calendar size={14} />
                        {new Date(m.scheduledAt || m.startedAt || m.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => copyLink(m.meetingId)}
                      className="btn btn-secondary btn-sm"
                    >
                      <Copy size={14} />
                    </button>
                    <Link to={`/join/${m.meetingId}`} className="btn btn-primary btn-sm">
                      {m.status === 'scheduled' ? 'Start' : 'Join'}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Previous Meetings */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 style={{ fontSize: '1.2rem' }}>Previous Meetings</h2>
            <Link to="/history" className="btn btn-ghost btn-sm">
              <History size={15} />
              View All
            </Link>
          </div>

          {loading ? (
            <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading previous meetings...
            </div>
          ) : previousMeetings.length === 0 ? (
            <div className="card" style={{ padding: 26, textAlign: 'center' }}>
              <p style={{ color: 'var(--text-secondary)' }}>
                Completed meetings will appear here with duration and participant logs.
              </p>
            </div>
          ) : (
            <div className="meeting-list">
              {previousMeetings.map((m) => (
                <div key={m.id} className="card meeting-row">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>{m.title}</strong>
                      <span className="badge badge-ended">Ended</span>
                      {m.isHost && <span className="badge badge-host">Host</span>}
                    </div>
                    <div className="meeting-row-meta">
                      <span className="meeting-code-pill">{m.meetingId}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Clock size={14} />
                        {Math.max(1, Math.round((m.durationSeconds || 0) / 60))} min
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Users size={14} />
                        {m.participantCount}
                      </span>
                    </div>
                  </div>
                  <Link to="/history" className="btn btn-secondary btn-sm">
                    Details
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* User Profile Summary */}
      <div className="card" style={{ padding: 22, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span
            className="avatar"
            style={{ width: 50, height: 50, fontSize: '1rem', backgroundColor: user?.avatarColor || '#6366f1' }}
          >
            {initials}
          </span>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>{user?.name}</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {user?.roleTitle || 'MeetSpace Member'} &bull; {user?.email}
            </div>
          </div>
        </div>
        <Link to="/profile" className="btn btn-secondary btn-sm">
          <UserIcon size={15} />
          Manage Profile
        </Link>
      </div>
    </SidebarLayout>
  );
}
