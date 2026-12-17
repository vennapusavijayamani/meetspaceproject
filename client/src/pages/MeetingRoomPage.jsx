import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MessageSquare,
  Users,
  PhoneOff,
  Copy,
  Shield,
  Hand,
  CircleDot,
  Square,
  Lock,
  Clock,
  Check,
  X,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { meetingAPI } from '../services/api';
import { useAgoraRTC } from '../hooks/useAgoraRTC';
import { useRecorder } from '../hooks/useRecorder';
import VideoTile from '../components/VideoTile';
import ChatPanel from '../components/ChatPanel';
import ParticipantsPanel from '../components/ParticipantsPanel';
import HostControlsModal from '../components/HostControlsModal';

function formatClock(totalSeconds) {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function MeetingRoomPage() {
  const { meetingId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { addToast } = useToast();

  const initialAudioEnabled = location.state?.initialAudioEnabled ?? true;
  const initialVideoEnabled = location.state?.initialVideoEnabled ?? true;
  const initialPasscode = location.state?.passcode || '';
  const initialJoinData = location.state?.joinData || null;

  const guestProfile = useMemo(() => {
    try {
      const raw = sessionStorage.getItem('meetspace_guest_profile');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const principal = useMemo(() => {
    if (user) return { ...user, isGuest: false };
    if (guestProfile) return { ...guestProfile, isGuest: true };
    return null;
  }, [user, guestProfile]);

  const [meeting, setMeeting] = useState(initialJoinData?.meeting || null);
  const [agoraConfig, setAgoraConfig] = useState(initialJoinData?.agora || null);
  const [authorized, setAuthorized] = useState(Boolean(initialJoinData && !initialJoinData.pendingApproval));
  const [waitingApproval, setWaitingApproval] = useState(Boolean(initialJoinData?.pendingApproval));
  const [rejectedByHost, setRejectedByHost] = useState(false);
  const [passcodePrompt, setPasscodePrompt] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState(initialPasscode);
  const [joinError, setJoinError] = useState('');
  const [loadingRoom, setLoadingRoom] = useState(!initialJoinData);

  const [activeDrawer, setActiveDrawer] = useState(null); // 'chat' | 'participants' | null
  const [unreadCount, setUnreadCount] = useState(0);
  const [pinnedId, setPinnedId] = useState(null);
  const [showHostModal, setShowHostModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const stageRef = useRef(null);
  const lastSeenMsgCountRef = useRef(0);

  const attemptJoinMeeting = useCallback(
    async (code = '') => {
      setLoadingRoom(true);
      setJoinError('');
      try {
        const { data } = await meetingAPI.join(meetingId, { passcode: code });
        setMeeting(data.meeting);
        if (data.pendingApproval) {
          setWaitingApproval(true);
          setAuthorized(false);
        } else {
          setAgoraConfig(data.agora || null);
          setWaitingApproval(false);
          setAuthorized(true);
          setPasscodePrompt(false);
        }
      } catch (err) {
        const msg = err.response?.data?.message || 'Unable to join meeting.';
        if (err.response?.data?.guestNameRequired || err.response?.data?.authRequired) {
          navigate(`/join/${meetingId}`, { replace: true });
          return;
        }
        if (err.response?.data?.passcodeRequired) {
          setPasscodePrompt(true);
        }
        setJoinError(msg);
      } finally {
        setLoadingRoom(false);
      }
    },
    [meetingId, navigate]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!principal) {
      navigate(`/join/${meetingId}`, { replace: true });
      return;
    }
    if (!initialJoinData) {
      attemptJoinMeeting(initialPasscode);
    }
  }, [authLoading, principal, initialJoinData, attemptJoinMeeting, initialPasscode, meetingId, navigate]);

  // Listen for host approval / rejection while in waiting room
  useEffect(() => {
    if (!waitingApproval || !principal) return undefined;
    const token =
      localStorage.getItem('meetspace_token') || sessionStorage.getItem('meetspace_guest_token');
    const waitingSocket = io('/', {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    waitingSocket.on('connect', () => {
      waitingSocket.emit('join-waiting-room', { meetingId });
    });

    waitingSocket.on('join-request-resolved', ({ principalId, decision }) => {
      if (principalId && principalId !== principal.id) return;
      if (decision === 'approved') {
        addToast('Host approved your request! Entering room...', 'success');
        attemptJoinMeeting(passcodeInput);
      } else if (decision === 'rejected') {
        setWaitingApproval(false);
        setRejectedByHost(true);
        setJoinError('Your request to join was declined by the host.');
      }
    });

    waitingSocket.on('meeting-ended', ({ endedBy }) => {
      setWaitingApproval(false);
      setJoinError(`This meeting was ended by ${endedBy || 'the host'}.`);
    });

    return () => {
      waitingSocket.disconnect();
    };
  }, [waitingApproval, principal, meetingId, addToast, attemptJoinMeeting, passcodeInput]);

  useEffect(() => {
    if (!authorized) return undefined;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [authorized]);

  const handleMeetingEnded = useCallback(
    (endedBy) => {
      addToast(`Meeting was ended by ${endedBy || 'the host'}.`, 'info');
      navigate(user ? '/history' : '/', { replace: true });
    },
    [addToast, navigate, user]
  );

  const handleRemoved = useCallback(
    (removedBy) => {
      addToast(`You were removed from the meeting by ${removedBy || 'the host'}.`, 'error');
      navigate(user ? '/dashboard' : '/', { replace: true });
    },
    [addToast, navigate, user]
  );

  const rtc = useAgoraRTC({
    meetingId: authorized ? meetingId : null,
    principal: authorized ? principal : null,
    agoraConfig,
    initialAudioEnabled,
    initialVideoEnabled,
    onToast: addToast,
    onMeetingEnded: handleMeetingEnded,
    onRemoved: handleRemoved,
  });

  const recorder = useRecorder({
    meetingId,
    stageRef,
    localStream: rtc.localStream,
    remoteStreams: rtc.remoteStreams,
    onStatusChange: rtc.notifyRecordingStatus,
    onToast: addToast,
  });

  useEffect(() => {
    if (activeDrawer === 'chat') {
      setUnreadCount(0);
      lastSeenMsgCountRef.current = rtc.messages.length;
    } else if (rtc.messages.length > lastSeenMsgCountRef.current) {
      setUnreadCount((prev) => prev + (rtc.messages.length - lastSeenMsgCountRef.current));
      lastSeenMsgCountRef.current = rtc.messages.length;
    }
  }, [rtc.messages.length, activeDrawer]);

  const handleCopyInvite = async () => {
    const link = `${window.location.origin}/join/${meetingId}`;
    try {
      await navigator.clipboard.writeText(link);
      addToast('Meeting invite link copied!', 'success');
    } catch {
      addToast(link, 'info');
    }
  };

  const handleLeaveOnly = async () => {
    if (recorder.isRecording) {
      recorder.stopRecording();
    }
    try {
      await meetingAPI.leave(meetingId);
    } catch {
      // Non-blocking
    }
    navigate(user ? '/dashboard' : '/', { replace: true });
  };

  const handleEndForAll = async () => {
    if (recorder.isRecording) {
      recorder.stopRecording();
    }
    const ok = await rtc.hostEndMeeting();
    if (!ok) {
      try {
        await meetingAPI.end(meetingId);
      } catch {
        // Fallback
      }
    }
    addToast('Meeting ended for all participants.', 'success');
    navigate('/history', { replace: true });
  };

  if (loadingRoom || authLoading) {
    return (
      <div className="page-loader" style={{ background: 'var(--room-bg)', color: '#fff' }}>
        <div className="spinner" />
        <p>Connecting to MeetSpace room...</p>
      </div>
    );
  }

  if (waitingApproval) {
    return (
      <div className="auth-page" style={{ minHeight: '100vh', background: 'var(--room-bg)' }}>
        <div className="card auth-card" style={{ textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', marginBottom: 14 }}>
            <span className="brand-icon" style={{ width: 52, height: 52, borderRadius: 14 }}>
              <Clock size={24} />
            </span>
          </div>
          <h2 style={{ marginBottom: 8 }}>Waiting for Host Approval</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', marginBottom: 20 }}>
            You are in the waiting room for <strong>{meeting?.title || meetingId}</strong>. You will
            enter automatically once {meeting?.hostName || 'the host'} approves your request.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
            <div className="spinner" />
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(user ? '/dashboard' : '/')}
          >
            Leave Waiting Room
          </button>
        </div>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="auth-page" style={{ minHeight: '100vh', background: 'var(--room-bg)' }}>
        <div className="card auth-card">
          <h2 style={{ marginBottom: 8 }}>
            {passcodePrompt ? 'Passcode Required' : rejectedByHost ? 'Request Declined' : 'Cannot Join Meeting'}
          </h2>
          {joinError && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{joinError}</span>
            </div>
          )}

          {passcodePrompt ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                attemptJoinMeeting(passcodeInput);
              }}
            >
              <div className="form-group">
                <label htmlFor="room-passcode" className="form-label">
                  Enter Meeting Passcode
                </label>
                <input
                  id="room-passcode"
                  type="password"
                  className="form-input"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                  Enter Room
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate(user ? '/dashboard' : '/')}
                >
                  Back
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => navigate(user ? '/dashboard' : '/')}
            >
              {user ? 'Return to Dashboard' : 'Return Home'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const selfTile = {
    socketId: rtc.selfSocketId || 'self',
    userId: principal?.id,
    name: principal?.name || 'You',
    avatarColor: principal?.avatarColor,
    role: rtc.isHost ? 'host' : principal?.isGuest ? 'guest' : 'participant',
    isGuest: Boolean(principal?.isGuest),
    audioEnabled: rtc.audioEnabled,
    videoEnabled: rtc.videoEnabled,
    screenSharing: rtc.screenSharing,
    handRaised: rtc.handRaised,
    agoraTrack: rtc.screenSharing ? null : rtc.localVideoTrack,
    stream: rtc.screenSharing && rtc.displayStream ? rtc.displayStream : rtc.localStream,
    isLocal: true,
    isSelf: true,
  };

  const remoteTiles = rtc.participants.map((p) => ({
    ...p,
    agoraTrack: p.agoraUid ? rtc.remoteVideoTracks[p.agoraUid] || null : null,
    stream: p.agoraUid ? rtc.remoteStreams[p.agoraUid] || null : null,
    isLocal: false,
    isSelf: false,
  }));

  const allTiles = [selfTile, ...remoteTiles];
  const screenSharer = allTiles.find((t) => t.screenSharing);
  const spotlightId = pinnedId || screenSharer?.socketId || null;
  const visibleTiles = spotlightId
    ? allTiles.filter((t) => t.socketId === spotlightId)
    : allTiles;

  return (
    <div className="meeting-room">
      <header className="room-header">
        <div className="room-title-group">
          <span
            className="brand-icon"
            style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }}
          >
            <Video size={16} />
          </span>
          <h2>{meeting?.title || 'MeetSpace Conference'}</h2>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="room-id-chip"
            title="Copy invite link"
          >
            <span>{meetingId}</span>
            <Copy size={13} />
          </button>
          {rtc.isLocked && (
            <span className="room-id-chip" style={{ color: '#fcd34d' }}>
              <Lock size={13} />
              Locked
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            className="room-id-chip"
            title={
              rtc.agoraMode === 'unconfigured'
                ? 'Set AGORA_APP_ID in server/.env for multi-user cloud Agora RTC'
                : 'Agora RTC connected'
            }
          >
            {rtc.agoraMode === 'token' || rtc.agoraMode === 'app-id-only'
              ? 'Agora RTC Live'
              : 'Local Media Mode'}
          </span>

          {(recorder.isRecording || rtc.remoteRecordingBy) && (
            <div className="recording-banner">
              <span className="recording-dot" />
              <span>
                {recorder.isRecording
                  ? `REC ${formatClock(recorder.recordingSeconds)}`
                  : `${rtc.remoteRecordingBy} is recording`}
              </span>
            </div>
          )}
          <span className="room-id-chip">
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#10b981',
                boxShadow: '0 0 8px #10b981',
              }}
            />
            {formatClock(elapsedSeconds)}
          </span>
        </div>
      </header>

      <div className="room-body">
        <div className="room-stage" ref={stageRef}>
          {rtc.isHost && rtc.pendingRequests.length > 0 && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                background: 'rgba(245, 158, 11, 0.16)',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                fontSize: '0.86rem',
                color: '#fef3c7',
              }}
            >
              <span>
                <strong>{rtc.pendingRequests[0].name}</strong> is waiting to join
                {rtc.pendingRequests.length > 1
                  ? ` (+${rtc.pendingRequests.length - 1} more)`
                  : ''}
                .
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(16, 185, 129, 0.25)', color: '#6ee7b7' }}
                  onClick={() => rtc.hostApproveParticipant(rtc.pendingRequests[0].participantId)}
                >
                  <Check size={14} />
                  Approve
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(239, 68, 68, 0.25)', color: '#fca5a5' }}
                  onClick={() => rtc.hostRejectParticipant(rtc.pendingRequests[0].participantId)}
                >
                  <X size={14} />
                  Decline
                </button>
              </div>
            </div>
          )}

          {rtc.mediaError && (
            <div
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                background: 'rgba(14, 165, 233, 0.16)',
                color: '#bae6fd',
                fontSize: '0.84rem',
              }}
            >
              {rtc.mediaError}
            </div>
          )}

          <div className={`video-grid ${spotlightId ? 'has-spotlight' : ''}`}>
            {visibleTiles.map((tile) => (
              <VideoTile
                key={tile.socketId}
                name={tile.name}
                avatarColor={tile.avatarColor}
                stream={tile.stream}
                agoraTrack={tile.agoraTrack}
                isLocal={tile.isLocal}
                isHost={tile.role === 'host'}
                isGuest={tile.isGuest}
                audioEnabled={tile.audioEnabled}
                videoEnabled={tile.videoEnabled}
                screenSharing={tile.screenSharing}
                handRaised={tile.handRaised}
                isPinned={pinnedId === tile.socketId}
                onTogglePin={
                  allTiles.length > 1
                    ? () =>
                        setPinnedId((prev) => (prev === tile.socketId ? null : tile.socketId))
                    : undefined
                }
              />
            ))}
          </div>

          {spotlightId && allTiles.length > 1 && (
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
              {allTiles
                .filter((t) => t.socketId !== spotlightId)
                .map((thumb) => (
                  <button
                    key={thumb.socketId}
                    type="button"
                    onClick={() => setPinnedId(thumb.socketId)}
                    className="room-id-chip"
                  >
                    {thumb.name} {thumb.isLocal ? '(You)' : ''}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setPinnedId(null)}
                className="room-id-chip"
                style={{ background: 'rgba(79,70,229,0.3)' }}
              >
                Show Grid
              </button>
            </div>
          )}
        </div>

        {activeDrawer === 'chat' && (
          <ChatPanel
            messages={rtc.messages}
            currentUserId={principal?.id}
            onSendMessage={rtc.sendChatMessage}
            onSendFile={rtc.sendChatFile}
            onClose={() => setActiveDrawer(null)}
          />
        )}

        {activeDrawer === 'participants' && (
          <ParticipantsPanel
            selfParticipant={selfTile}
            participants={rtc.participants}
            pendingRequests={rtc.pendingRequests}
            isHost={rtc.isHost}
            isLocked={rtc.isLocked}
            onApproveRequest={rtc.hostApproveParticipant}
            onRejectRequest={rtc.hostRejectParticipant}
            onMuteParticipant={rtc.hostMuteParticipant}
            onMuteAll={rtc.hostMuteAll}
            onRemoveParticipant={rtc.hostRemoveParticipant}
            onToggleLock={rtc.hostToggleLock}
            onClose={() => setActiveDrawer(null)}
          />
        )}
      </div>

      <footer className="room-controls">
        <div className="controls-center">
          <button
            type="button"
            onClick={rtc.toggleAudio}
            className={`ctrl-btn ${rtc.audioEnabled ? '' : 'off'}`}
            title={rtc.audioEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            aria-label={rtc.audioEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
          >
            {rtc.audioEnabled ? <Mic size={20} /> : <MicOff size={20} />}
          </button>

          <button
            type="button"
            onClick={rtc.toggleVideo}
            className={`ctrl-btn ${rtc.videoEnabled ? '' : 'off'}`}
            title={rtc.videoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
            aria-label={rtc.videoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
          >
            {rtc.videoEnabled ? <Video size={20} /> : <VideoOff size={20} />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!rtc.screenSharing && !rtc.screenShareSupported) {
                addToast(
                  window.isSecureContext
                    ? 'Screen sharing is restricted by this mobile browser. Use desktop Chrome/Edge on localhost, or share files in Chat.'
                    : 'Screen sharing requires http://localhost:5173 or HTTPS.',
                  'error'
                );
                return;
              }
              rtc.toggleScreenShare();
            }}
            className={`ctrl-btn ${rtc.screenSharing ? 'active' : ''}`}
            style={!rtc.screenSharing && !rtc.screenShareSupported ? { opacity: 0.55 } : undefined}
            title={
              !rtc.screenSharing && !rtc.screenShareSupported
                ? 'Screen sharing is restricted on mobile browsers (works on desktop localhost/HTTPS)'
                : rtc.screenSharing
                  ? 'Stop Screen Sharing'
                  : 'Share Screen'
            }
            aria-label={rtc.screenSharing ? 'Stop Screen Sharing' : 'Share Screen'}
          >
            <MonitorUp size={20} />
          </button>

          <button
            type="button"
            onClick={rtc.toggleRaiseHand}
            className={`ctrl-btn ${rtc.handRaised ? 'active' : ''}`}
            title={rtc.handRaised ? 'Lower Hand' : 'Raise Hand'}
            aria-label={rtc.handRaised ? 'Lower Hand' : 'Raise Hand'}
          >
            <Hand size={20} />
          </button>

          <button
            type="button"
            onClick={recorder.toggleRecording}
            className={`ctrl-btn ${recorder.isRecording ? 'recording' : ''}`}
            title={recorder.isRecording ? 'Stop Recording' : 'Record Meeting'}
            aria-label={recorder.isRecording ? 'Stop Recording' : 'Record Meeting'}
          >
            {recorder.isRecording ? <Square size={18} /> : <CircleDot size={20} />}
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveDrawer((prev) => (prev === 'participants' ? null : 'participants'))
            }
            className={`ctrl-btn ${activeDrawer === 'participants' ? 'active' : ''}`}
            title="Participants"
            aria-label="Participants"
          >
            <Users size={20} />
            <span className="ctrl-badge">
              {allTiles.length + (rtc.isHost ? rtc.pendingRequests.length : 0)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer((prev) => (prev === 'chat' ? null : 'chat'))}
            className={`ctrl-btn ${activeDrawer === 'chat' ? 'active' : ''}`}
            title="Meeting Chat"
            aria-label="Meeting Chat"
          >
            <MessageSquare size={20} />
            {unreadCount > 0 && <span className="ctrl-badge">{unreadCount}</span>}
          </button>

          {rtc.isHost && (
            <button
              type="button"
              onClick={() => setShowHostModal(true)}
              className="ctrl-btn"
              title="Host Controls"
              aria-label="Host Controls"
            >
              <Shield size={20} />
            </button>
          )}

          <button
            type="button"
            onClick={() => (rtc.isHost ? setShowLeaveModal(true) : handleLeaveOnly())}
            className="ctrl-btn off ctrl-btn-pill"
            title="Leave or End Meeting"
          >
            <PhoneOff size={18} />
            <span>{rtc.isHost ? 'End / Leave' : 'Leave'}</span>
          </button>
        </div>
      </footer>

      {showHostModal && (
        <HostControlsModal
          isLocked={rtc.isLocked}
          requiresApproval={rtc.requiresApproval}
          allowGuestJoin={rtc.allowGuestJoin}
          onToggleLock={rtc.hostToggleLock}
          onUpdateSettings={rtc.hostUpdateSettings}
          onMuteAll={rtc.hostMuteAll}
          onEndMeeting={handleEndForAll}
          onClose={() => setShowHostModal(false)}
        />
      )}

      {showLeaveModal && (
        <div className="modal-backdrop" onClick={() => setShowLeaveModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 8 }}>Leave or End Meeting?</h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: 20 }}>
              As the host, you can leave the call while keeping it open for others, or end the
              meeting for everyone.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" className="btn btn-danger" onClick={handleEndForAll}>
                End Meeting for Everyone
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleLeaveOnly}>
                Leave Meeting Only
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowLeaveModal(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
