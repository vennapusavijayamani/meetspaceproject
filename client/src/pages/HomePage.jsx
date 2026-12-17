import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Video,
  Mic,
  MonitorUp,
  MessageSquare,
  ShieldCheck,
  Users,
  CircleDot,
  ArrowRight,
  Sparkles,
  PhoneOff,
  CalendarPlus,
  CheckCircle2,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { extractMeetingIdFromInput } from '../services/api';

const FEATURES = [
  {
    icon: Video,
    title: 'HD Agora RTC Video & Audio',
    description:
      'Low-latency Agora RTC audio and video conferencing with microphone mute, camera toggle, and adaptive multi-participant grid.',
  },
  {
    icon: MonitorUp,
    title: 'Real-Time Screen Sharing',
    description:
      'Share slides, applications, or entire screens via Agora RTC with automatic spotlight layout and instant stop sharing.',
  },
  {
    icon: MessageSquare,
    title: 'Live Chat & File Sharing',
    description:
      'Exchange Socket.IO messages and share documents or images directly inside the meeting room with full history.',
  },
  {
    icon: ShieldCheck,
    title: 'Host & Waiting Room Controls',
    description:
      'Approve or reject joining requests, allow guest participation, mute participants, lock rooms, and end meetings for all.',
  },
  {
    icon: CalendarPlus,
    title: 'Scheduling & Email Invites',
    description:
      'Schedule future meetings, send automated email invitations, and manage upcoming or completed sessions.',
  },
  {
    icon: CircleDot,
    title: 'Meeting Recording & History',
    description:
      'Capture meeting sessions with one click and review searchable MongoDB logs with participants and durations.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Create or Schedule a Room',
    description: 'Start an instant meeting or schedule a future session with passcodes and waiting room controls.',
  },
  {
    step: '02',
    title: 'Invite via Link or Email',
    description: 'Send email invitations or share the unique Meeting ID — registered users and guests can join.',
  },
  {
    step: '03',
    title: 'Collaborate with Agora & Socket.IO',
    description: 'Connect over HD video, share screens, send files in chat, and manage participants in real time.',
  },
];

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [quickCode, setQuickCode] = useState('');

  const handleQuickJoin = (e) => {
    e.preventDefault();
    const id = extractMeetingIdFromInput(quickCode);
    if (!id) return;
    navigate(`/join/${id}`);
  };

  return (
    <div>
      <Navbar />

      <section className="hero-section">
        <div className="hero-orb-left" aria-hidden="true" />
        <div className="hero-orb-right" aria-hidden="true" />

        <div className="hero-inner">
          <div className="animate-fade-in">
            <div className="hero-pill">
              <Sparkles size={15} />
              <span>Powered by Agora RTC SDK &amp; Socket.IO</span>
            </div>

            <h1 className="hero-title">
              Connect, Collaborate, and Meet{' '}
              <span className="hero-gradient">Without Friction.</span>
            </h1>

            <p className="hero-subtitle">
              MeetSpace delivers crystal-clear Agora video conferencing, instant screen sharing,
              scheduled email invites, guest waiting rooms, file sharing, and host controls in one unified workspace.
            </p>

            <div className="hero-cta-row">
              <Link
                to={isAuthenticated ? '/create-meeting' : '/register'}
                className="btn btn-primary btn-lg"
              >
                <Video size={19} />
                {isAuthenticated ? 'Start New Meeting' : 'Create Free Account'}
              </Link>
              <Link
                to={isAuthenticated ? '/dashboard' : '/join'}
                className="btn btn-secondary btn-lg"
              >
                {isAuthenticated ? 'Go to Dashboard' : 'Join as Guest'}
                <ArrowRight size={18} />
              </Link>
            </div>

            <form onSubmit={handleQuickJoin} className="hero-quick-join">
              <input
                type="text"
                placeholder="Enter Meeting ID or paste invite link..."
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                aria-label="Meeting ID or Link"
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!quickCode.trim()}>
                Join Room
              </button>
            </form>

            <div className="hero-trust-row">
              <span className="hero-trust-item">
                <CheckCircle2 size={15} color="#60a5fa" />
                Agora RTC Audio &amp; Video
              </span>
              <span className="hero-trust-item">
                <CheckCircle2 size={15} color="#a78bfa" />
                Socket.IO Chat &amp; Files
              </span>
              <span className="hero-trust-item">
                <CheckCircle2 size={15} color="#34d399" />
                Guest Join &amp; Host Approval
              </span>
            </div>
          </div>

          <div className="hero-mockup animate-fade-in">
            <div className="mockup-topbar">
              <span>Weekly Product Sync &bull; ms-k4m-9p2x</span>
              <span className="mockup-live-badge">
                <span className="mockup-live-dot" />
                Live &bull; 04:18
              </span>
            </div>

            <div className="mockup-grid">
              {[
                { name: 'Aarav Sharma (Host)', initials: 'AS', color: '#4f46e5', speaking: true },
                { name: 'Priya Nair', initials: 'PN', color: '#2563eb', speaking: false },
                { name: 'Rohan Verma', initials: 'RV', color: '#7c3aed', speaking: false },
                { name: 'Maya Chen (Guest)', initials: 'MC', color: '#9333ea', speaking: false },
              ].map((person) => (
                <div key={person.name} className={`mockup-tile ${person.speaking ? 'speaking' : ''}`}>
                  <span
                    className="avatar"
                    style={{ width: 50, height: 50, backgroundColor: person.color, fontSize: '1rem' }}
                  >
                    {person.initials}
                  </span>
                  <span className="mockup-tile-name">{person.name}</span>
                </div>
              ))}
            </div>

            <div className="mockup-controls">
              <span className="mockup-btn">
                <Mic size={16} />
              </span>
              <span className="mockup-btn">
                <Video size={16} />
              </span>
              <span className="mockup-btn">
                <MonitorUp size={16} />
              </span>
              <span className="mockup-btn">
                <Users size={16} />
              </span>
              <span className="mockup-btn">
                <MessageSquare size={16} />
              </span>
              <span className="mockup-btn mockup-btn-red">
                <PhoneOff size={16} />
              </span>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="section">
        <div className="section-header">
          <span className="section-kicker">Platform Capabilities</span>
          <h2>Built for Modern Remote Collaboration</h2>
          <p>
            Every essential video conferencing capability engineered with React, Node.js,
            MongoDB, Socket.IO, and Agora RTC SDK.
          </p>
        </div>

        <div className="features-grid">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="card feature-card">
                <div className="feature-icon">
                  <Icon size={22} />
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section id="how-it-works" className="section" style={{ paddingTop: 12 }}>
        <div className="section-header" style={{ marginBottom: 36 }}>
          <span className="section-kicker">Simple Workflow</span>
          <h2>Start Collaborating in Three Steps</h2>
          <p>Go from sign-in or guest invite to a live multi-participant video conference in seconds.</p>
        </div>

        <div className="steps-grid">
          {STEPS.map((item) => (
            <div key={item.step} className="card step-card">
              <div className="step-number">{item.step}</div>
              <h3 style={{ fontSize: '1.08rem', marginBottom: 8 }}>{item.title}</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                {item.description}
              </p>
            </div>
          ))}
        </div>

        <div className="card cta-banner">
          <div style={{ maxWidth: 620 }}>
            <h2 style={{ color: '#fff', fontSize: '1.85rem', marginBottom: 8 }}>
              Ready to launch your next meeting?
            </h2>
            <p style={{ color: 'var(--text-secondary)' }}>
              Create an instant meeting room in seconds, schedule ahead with email invitations,
              and collaborate securely with your team.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <Link to={isAuthenticated ? '/create-meeting' : '/register'} className="btn btn-primary btn-lg">
              {isAuthenticated ? 'Create a Meeting' : 'Get Started Free'}
              <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </section>

      <footer className="footer">
        <p>
          MeetSpace &ndash; High-Quality Video Conferencing Solution &bull; Built with React, Node.js,
          Express, MongoDB, Socket.IO &amp; Agora RTC
        </p>
      </footer>
    </div>
  );
}
