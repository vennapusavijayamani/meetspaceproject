import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  UserMinus,
  Lock,
  Unlock,
  VolumeX,
  Check,
  X,
  Clock,
} from 'lucide-react';

export default function ParticipantsPanel({
  selfParticipant,
  participants,
  pendingRequests = [],
  isHost,
  isLocked,
  onApproveRequest,
  onRejectRequest,
  onMuteParticipant,
  onMuteAll,
  onRemoveParticipant,
  onToggleLock,
  onClose,
}) {
  const allParticipants = [selfParticipant, ...participants];

  return (
    <aside className="room-drawer">
      <div className="drawer-header">
        <h3>Participants ({allParticipants.length})</h3>
        <button
          type="button"
          onClick={onClose}
          style={{ color: '#94a3b8' }}
          aria-label="Close participants"
        >
          <X size={18} />
        </button>
      </div>

      {isHost && (
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid var(--room-border)',
            display: 'flex',
            gap: 8,
          }}
        >
          <button
            type="button"
            onClick={onMuteAll}
            className="btn btn-sm"
            style={{ flex: 1, background: 'rgba(255,255,255,0.08)', color: '#fff' }}
          >
            <VolumeX size={14} />
            Mute All
          </button>
          <button
            type="button"
            onClick={onToggleLock}
            className="btn btn-sm"
            style={{
              flex: 1,
              background: isLocked ? 'rgba(245,158,11,0.22)' : 'rgba(255,255,255,0.08)',
              color: isLocked ? '#fcd34d' : '#fff',
            }}
          >
            {isLocked ? <Unlock size={14} /> : <Lock size={14} />}
            {isLocked ? 'Unlock' : 'Lock Room'}
          </button>
        </div>
      )}

      <div className="drawer-body">
        {isHost && pendingRequests.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#fcd34d',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginBottom: 8,
              }}
            >
              <Clock size={13} />
              Waiting Room Requests ({pendingRequests.length})
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {pendingRequests.map((req) => (
                <div
                  key={req.participantId}
                  className="participant-item"
                  style={{
                    borderColor: 'rgba(245, 158, 11, 0.4)',
                    background: 'rgba(245, 158, 11, 0.1)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 600, color: '#fff' }}>
                      {req.name}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>
                      {req.isGuest ? 'Guest' : 'Registered'} {req.email ? `• ${req.email}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => onApproveRequest?.(req.participantId)}
                      title="Approve"
                      style={{
                        padding: '5px 8px',
                        borderRadius: 6,
                        background: 'rgba(16, 185, 129, 0.25)',
                        color: '#6ee7b7',
                      }}
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectRequest?.(req.participantId)}
                      title="Reject"
                      style={{
                        padding: '5px 8px',
                        borderRadius: 6,
                        background: 'rgba(239, 68, 68, 0.25)',
                        color: '#fca5a5',
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {allParticipants.map((p) => {
          const initials = (p.name || 'U')
            .split(' ')
            .map((part) => part[0])
            .join('')
            .slice(0, 2)
            .toUpperCase();

          return (
            <div key={p.socketId || 'self'} className="participant-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span
                  className="avatar"
                  style={{
                    width: 34,
                    height: 34,
                    fontSize: '0.78rem',
                    backgroundColor: p.avatarColor || '#4f46e5',
                  }}
                >
                  {initials}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      color: '#f8fafc',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.name} {p.isSelf ? '(You)' : ''}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    {p.role === 'host' ? 'Host' : p.isGuest ? 'Guest' : 'Participant'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: p.audioEnabled ? '#34d399' : '#f87171' }}>
                  {p.audioEnabled ? <Mic size={15} /> : <MicOff size={15} />}
                </span>
                <span style={{ color: p.videoEnabled ? '#34d399' : '#94a3b8' }}>
                  {p.videoEnabled ? <Video size={15} /> : <VideoOff size={15} />}
                </span>

                {isHost && !p.isSelf && (
                  <>
                    <button
                      type="button"
                      onClick={() => onMuteParticipant(p.socketId)}
                      title="Mute participant"
                      style={{
                        padding: 5,
                        borderRadius: 6,
                        color: '#cbd5e1',
                        background: 'rgba(255,255,255,0.08)',
                      }}
                    >
                      <MicOff size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveParticipant(p.socketId)}
                      title="Remove participant"
                      style={{
                        padding: 5,
                        borderRadius: 6,
                        color: '#fca5a5',
                        background: 'rgba(239,68,68,0.2)',
                      }}
                    >
                      <UserMinus size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
