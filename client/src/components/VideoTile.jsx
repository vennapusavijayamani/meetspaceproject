import { useEffect, useRef } from 'react';
import { Mic, MicOff, VideoOff, Hand, Pin, PinOff, MonitorUp } from 'lucide-react';

export default function VideoTile({
  name,
  avatarColor = '#4f46e5',
  stream,
  agoraTrack,
  isLocal = false,
  isHost = false,
  isGuest = false,
  audioEnabled = true,
  videoEnabled = true,
  screenSharing = false,
  handRaised = false,
  isPinned = false,
  onTogglePin,
}) {
  const videoRef = useRef(null);
  const agoraContainerRef = useRef(null);

  const useAgoraContainer = Boolean(agoraTrack && !screenSharing);

  useEffect(() => {
    if (useAgoraContainer && agoraContainerRef.current && agoraTrack) {
      agoraTrack.play(agoraContainerRef.current);
      return () => {
        try {
          agoraTrack.stop();
        } catch {
          // Ignore
        }
      };
    }
    return undefined;
  }, [agoraTrack, useAgoraContainer]);

  useEffect(() => {
    if (!useAgoraContainer && videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream, useAgoraContainer]);

  const hasTrack =
    Boolean(agoraTrack) || Boolean(stream && stream.getVideoTracks().length > 0);
  const showVideo = Boolean(hasTrack && (videoEnabled || screenSharing));

  const initials = (name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className={`video-tile ${isLocal && !screenSharing ? 'mirror' : ''} ${
        screenSharing ? 'screen-share' : ''
      }`}
    >
      {showVideo ? (
        useAgoraContainer ? (
          <div
            ref={agoraContainerRef}
            style={{ width: '100%', height: '100%', position: 'relative' }}
          />
        ) : (
          <video ref={videoRef} autoPlay playsInline muted={isLocal} />
        )
      ) : (
        <div className="video-placeholder">
          <span
            className="avatar"
            style={{
              width: 72,
              height: 72,
              fontSize: '1.5rem',
              backgroundColor: avatarColor,
            }}
          >
            {initials}
          </span>
          <span style={{ fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <VideoOff size={15} />
            Camera Off
          </span>
        </div>
      )}

      {handRaised && (
        <div className="tile-hand-badge">
          <Hand size={13} />
          Hand Raised
        </div>
      )}

      {onTogglePin && (
        <button
          type="button"
          onClick={onTogglePin}
          title={isPinned ? 'Unpin' : 'Pin tile'}
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            zIndex: 5,
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: 'rgba(11, 17, 32, 0.72)',
            color: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isPinned ? <PinOff size={15} /> : <Pin size={15} />}
        </button>
      )}

      <div className="tile-overlay-bottom" style={{ zIndex: 5 }}>
        <div className="tile-name-pill">
          {screenSharing && <MonitorUp size={14} color="#38bdf8" />}
          <span>
            {name}
            {isLocal ? ' (You)' : ''}
          </span>
          {isHost && (
            <span
              style={{
                fontSize: '0.7rem',
                padding: '2px 7px',
                borderRadius: 6,
                background: 'linear-gradient(135deg, rgba(59,130,246,0.35), rgba(147,51,234,0.45))',
                border: '1px solid rgba(167, 139, 250, 0.35)',
                color: '#ede9fe',
                fontWeight: 600,
              }}
            >
              Host
            </span>
          )}
          {isGuest && !isHost && (
            <span
              style={{
                fontSize: '0.7rem',
                padding: '2px 7px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.2)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#bae6fd',
                fontWeight: 600,
              }}
            >
              Guest
            </span>
          )}
        </div>

        <div className="tile-status-icons">
          <span
            className={`tile-icon-badge ${audioEnabled ? '' : 'muted'}`}
            title={audioEnabled ? 'Mic On' : 'Muted'}
          >
            {audioEnabled ? <Mic size={14} /> : <MicOff size={14} />}
          </span>
        </div>
      </div>
    </div>
  );
}
