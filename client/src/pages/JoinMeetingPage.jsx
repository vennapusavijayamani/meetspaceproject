import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  LogIn,
  AlertCircle,
  Lock,
  UserCheck,
} from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { meetingAPI, extractMeetingIdFromInput } from '../services/api';

export default function JoinMeetingPage() {
  const { meetingId: routeMeetingId } = useParams();
  const { user, isAuthenticated } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [meetingInput, setMeetingInput] = useState(routeMeetingId || '');
  const [passcode, setPasscode] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [meetingInfo, setMeetingInfo] = useState(null);
  const [needsPasscode, setNeedsPasscode] = useState(false);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);

  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [mediaNotice, setMediaNotice] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    const targetId = extractMeetingIdFromInput(meetingInput);
    if (!targetId || targetId.length < 5) {
      setMeetingInfo(null);
      return;
    }
    const timer = setTimeout(() => {
      meetingAPI
        .getById(targetId)
        .then(({ data }) => {
          setMeetingInfo(data.meeting);
          setNeedsPasscode(data.meeting.hasPasscode && !data.meeting.isHost);
        })
        .catch(() => {
          setMeetingInfo(null);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [meetingInput]);

  useEffect(() => {
    if (routeMeetingId) {
      setMeetingInput(routeMeetingId);
    }
  }, [routeMeetingId]);

  useEffect(() => {
    let cancelled = false;
    async function startPreview() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Camera/microphone API is unavailable in this browser.');
        setAudioEnabled(false);
        setVideoEnabled(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setMediaNotice('Camera or microphone permission unavailable. You can still join with audio/chat.');
        setVideoEnabled(false);
      }
    }
    startPreview();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const togglePreviewAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
  };

  const togglePreviewVideo = () => {
    const next = !videoEnabled;
    setVideoEnabled(next);
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    setError('');

    const normalizedId = extractMeetingIdFromInput(meetingInput);
    if (!normalizedId) {
      setError('Please enter a valid Meeting ID or invite link.');
      return;
    }

    if (!isAuthenticated && guestName.trim().length < 2) {
      setError('Please enter your display name (at least 2 characters) to join as a guest.');
      return;
    }

    setJoining(true);
    try {
      const payload = { passcode };
      if (!isAuthenticated) {
        payload.guestName = guestName.trim();
        payload.guestEmail = guestEmail.trim();
      }
      const { data } = await meetingAPI.join(normalizedId, payload);

      if (data.guestToken && data.guest) {
        sessionStorage.setItem('meetspace_guest_token', data.guestToken);
        sessionStorage.setItem('meetspace_guest_profile', JSON.stringify(data.guest));
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      navigate(`/meeting/${normalizedId}`, {
        state: {
          initialAudioEnabled: audioEnabled,
          initialVideoEnabled: videoEnabled,
          passcode,
          joinData: data,
        },
      });
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to join meeting.';
      if (err.response?.data?.passcodeRequired) {
        setNeedsPasscode(true);
      }
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setJoining(false);
    }
  };

  const displayName = user?.name || guestName || 'Guest';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'G';

  return (
    <SidebarLayout>
      <div className="page-header">
        <div>
          <h1>Join a Meeting</h1>
          <p>
            {isAuthenticated
              ? 'Check your audio and video preview before entering the conference room.'
              : 'Join directly as a guest using a Meeting ID or invitation link.'}
          </p>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card" style={{ padding: 26 }}>
          <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>Studio Audio &amp; Video Preview</h2>

          <div className="preview-video-box">
            {videoEnabled && !mediaNotice ? (
              <video ref={videoRef} autoPlay muted playsInline />
            ) : (
              <div className="video-placeholder">
                <span
                  className="avatar"
                  style={{
                    width: 72,
                    height: 72,
                    fontSize: '1.45rem',
                    backgroundColor: user?.avatarColor || '#0ea5e9',
                  }}
                >
                  {initials}
                </span>
                <span style={{ fontSize: '0.88rem' }}>
                  {videoEnabled ? 'Connecting camera...' : 'Camera is off'}
                </span>
              </div>
            )}
          </div>

          {mediaNotice && (
            <div className="alert alert-info" style={{ marginBottom: 14 }}>
              <AlertCircle size={17} />
              <span>{mediaNotice}</span>
            </div>
          )}

          <div className="preview-controls">
            <button
              type="button"
              onClick={togglePreviewAudio}
              className={`btn ${audioEnabled ? 'btn-secondary' : 'btn-danger'}`}
            >
              {audioEnabled ? <Mic size={17} /> : <MicOff size={17} />}
              {audioEnabled ? 'Mic On' : 'Mic Muted'}
            </button>
            <button
              type="button"
              onClick={togglePreviewVideo}
              className={`btn ${videoEnabled ? 'btn-secondary' : 'btn-danger'}`}
            >
              {videoEnabled ? <Video size={17} /> : <VideoOff size={17} />}
              {videoEnabled ? 'Camera On' : 'Camera Off'}
            </button>
          </div>
        </div>

        <div className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: 14 }}>Enter Meeting Room</h2>

          {meetingInfo && (
            <div className="alert alert-info">
              <Video size={18} />
              <span>
                Joining <strong>{meetingInfo.title}</strong> (Host: {meetingInfo.hostName})
                {meetingInfo.requiresApproval ? ' • Waiting room enabled' : ''}
              </span>
            </div>
          )}

          {meetingInfo && meetingInfo.allowGuestJoin === false && !isAuthenticated && (
            <div className="alert alert-error">
              <UserCheck size={18} />
              <span>
                This meeting requires a registered account.{' '}
                <Link to="/login" style={{ textDecoration: 'underline', fontWeight: 700 }}>
                  Sign In
                </Link>
              </span>
            </div>
          )}

          {error && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleJoin}>
            <div className="form-group">
              <label htmlFor="join-meeting-id" className="form-label">
                Meeting ID or Invite Link
              </label>
              <input
                id="join-meeting-id"
                type="text"
                className="form-input"
                placeholder="e.g. abc-defg-hij or http://.../join/abc-defg-hij"
                value={meetingInput}
                onChange={(e) => setMeetingInput(e.target.value)}
                required
              />
            </div>

            {!isAuthenticated && (
              <>
                <div className="form-group">
                  <label htmlFor="guest-name" className="form-label">
                    Your Display Name (Guest)
                  </label>
                  <input
                    id="guest-name"
                    type="text"
                    className="form-input"
                    placeholder="Enter your name for the meeting"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="guest-email" className="form-label">
                    Email <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
                  </label>
                  <input
                    id="guest-email"
                    type="email"
                    className="form-input"
                    placeholder="you@example.com"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                  />
                </div>
              </>
            )}

            {(needsPasscode || passcode) && (
              <div className="form-group">
                <label htmlFor="join-passcode" className="form-label">
                  <Lock size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  Meeting Passcode
                </label>
                <input
                  id="join-passcode"
                  type="password"
                  className="form-input"
                  placeholder="Enter room passcode"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                />
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%', marginTop: 8 }}
              disabled={joining || (meetingInfo && meetingInfo.allowGuestJoin === false && !isAuthenticated)}
            >
              <LogIn size={18} />
              {joining ? 'Connecting...' : meetingInfo?.requiresApproval ? 'Request to Join' : 'Join Meeting Room'}
            </button>
          </form>

          {!isAuthenticated && (
            <p className="auth-footer" style={{ marginTop: 16 }}>
              Have a MeetSpace account?{' '}
              <Link to="/login" state={{ from: `/join/${extractMeetingIdFromInput(meetingInput)}` }}>
                Sign in instead
              </Link>
            </p>
          )}
        </div>
      </div>
    </SidebarLayout>
  );
}
