import { useEffect, useRef, useState, useCallback } from 'react';
import AgoraRTC from 'agora-rtc-sdk-ng';
import { io } from 'socket.io-client';
import { meetingAPI } from '../services/api';

AgoraRTC.setLogLevel(3);

export function useAgoraRTC({
  meetingId,
  principal,
  agoraConfig,
  initialAudioEnabled = true,
  initialVideoEnabled = true,
  onToast,
  onMeetingEnded,
  onRemoved,
}) {
  const [connected, setConnected] = useState(false);
  const [agoraMode, setAgoraMode] = useState(agoraConfig?.mode || 'unconfigured');
  const [participants, setParticipants] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [remoteVideoTracks, setRemoteVideoTracks] = useState({});
  const [localStream, setLocalStream] = useState(null);
  const [localVideoTrack, setLocalVideoTrack] = useState(null);
  const [displayStream, setDisplayStream] = useState(null);
  const [messages, setMessages] = useState([]);
  const [audioEnabled, setAudioEnabled] = useState(initialAudioEnabled);
  const [videoEnabled, setVideoEnabled] = useState(initialVideoEnabled);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [allowGuestJoin, setAllowGuestJoin] = useState(true);
  const [remoteRecordingBy, setRemoteRecordingBy] = useState(null);
  const [selfSocketId, setSelfSocketId] = useState(null);
  const [mediaError, setMediaError] = useState('');

  const socketRef = useRef(null);
  const agoraClientRef = useRef(null);
  const localAudioTrackRef = useRef(null);
  const localVideoTrackRef = useRef(null);
  const screenTrackRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const remoteUsersMapRef = useRef(new Map());

  const audioEnabledRef = useRef(initialAudioEnabled);
  const videoEnabledRef = useRef(initialVideoEnabled);

  const onToastRef = useRef(onToast);
  const onMeetingEndedRef = useRef(onMeetingEnded);
  const onRemovedRef = useRef(onRemoved);
  onToastRef.current = onToast;
  onMeetingEndedRef.current = onMeetingEnded;
  onRemovedRef.current = onRemoved;

  const rebuildLocalStream = useCallback((audioTrack, videoTrack) => {
    const mediaTracks = [];
    if (audioTrack?.getMediaStreamTrack) {
      mediaTracks.push(audioTrack.getMediaStreamTrack());
    }
    if (videoTrack?.getMediaStreamTrack) {
      mediaTracks.push(videoTrack.getMediaStreamTrack());
    }
    if (mediaTracks.length > 0) {
      const stream = new MediaStream(mediaTracks);
      localStreamRef.current = stream;
      setLocalStream(stream);
    }
  }, []);

  useEffect(() => {
    if (!meetingId || !principal) return undefined;

    let cancelled = false;
    const resolvedAppId = (agoraConfig?.appId || import.meta.env.VITE_AGORA_APP_ID || '').trim();
    const resolvedChannel = agoraConfig?.channelName || meetingId;
    const resolvedUid = agoraConfig?.uid || null;
    const resolvedToken = agoraConfig?.token || null;

    async function initRoom() {
      // 1. Acquire local audio & video tracks via Agora SDK (or browser fallback)
      let audioTrack = null;
      let videoTrack = null;

      if (resolvedAppId) {
        try {
          const [micTrack, camTrack] = await AgoraRTC.createMicrophoneAndCameraTracks();
          audioTrack = micTrack;
          videoTrack = camTrack;
        } catch {
          try {
            audioTrack = await AgoraRTC.createMicrophoneAudioTrack();
            videoEnabledRef.current = false;
            setVideoEnabled(false);
            setMediaError('Camera unavailable; joined with audio only.');
          } catch {
            audioEnabledRef.current = false;
            videoEnabledRef.current = false;
            setAudioEnabled(false);
            setVideoEnabled(false);
            setMediaError('No camera/microphone detected. Joined in viewer/chat mode.');
          }
        }
      } else if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          if (!cancelled) {
            stream.getAudioTracks().forEach((t) => {
              t.enabled = audioEnabledRef.current;
            });
            stream.getVideoTracks().forEach((t) => {
              t.enabled = videoEnabledRef.current;
            });
            localStreamRef.current = stream;
            setLocalStream(stream);
          } else {
            stream.getTracks().forEach((t) => t.stop());
          }
        } catch {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (!cancelled) {
              stream.getAudioTracks().forEach((t) => {
                t.enabled = audioEnabledRef.current;
              });
              localStreamRef.current = stream;
              setLocalStream(stream);
              videoEnabledRef.current = false;
              setVideoEnabled(false);
              setMediaError('Camera unavailable; joined with audio only.');
            } else {
              stream.getTracks().forEach((t) => t.stop());
            }
          } catch {
            audioEnabledRef.current = false;
            videoEnabledRef.current = false;
            setAudioEnabled(false);
            setVideoEnabled(false);
            setMediaError('No camera/microphone detected. Joined in viewer/chat mode.');
          }
        }
      }

      if (cancelled) {
        audioTrack?.close();
        videoTrack?.close();
        return;
      }

      if (audioTrack) {
        await audioTrack.setEnabled(audioEnabledRef.current).catch(() => {});
        localAudioTrackRef.current = audioTrack;
      }
      if (videoTrack) {
        await videoTrack.setEnabled(videoEnabledRef.current).catch(() => {});
        localVideoTrackRef.current = videoTrack;
        setLocalVideoTrack(videoTrack);
      }
      if (audioTrack || videoTrack) {
        rebuildLocalStream(audioTrack, videoTrack);
      }

      // 2. Join Agora RTC channel when App ID is configured
      let joinedAgoraUid = resolvedUid;
      if (resolvedAppId) {
        try {
          const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
          agoraClientRef.current = client;

          client.on('user-published', async (remoteUser, mediaType) => {
            await client.subscribe(remoteUser, mediaType);
            remoteUsersMapRef.current.set(remoteUser.uid, remoteUser);

            if (mediaType === 'audio' && remoteUser.audioTrack) {
              remoteUser.audioTrack.play();
            }
            if (mediaType === 'video' && remoteUser.videoTrack) {
              setRemoteVideoTracks((prev) => ({
                ...prev,
                [remoteUser.uid]: remoteUser.videoTrack,
              }));
            }

            const tracks = [];
            if (remoteUser.audioTrack?.getMediaStreamTrack) {
              tracks.push(remoteUser.audioTrack.getMediaStreamTrack());
            }
            if (remoteUser.videoTrack?.getMediaStreamTrack) {
              tracks.push(remoteUser.videoTrack.getMediaStreamTrack());
            }
            if (tracks.length > 0) {
              setRemoteStreams((prev) => ({
                ...prev,
                [remoteUser.uid]: new MediaStream(tracks),
              }));
            }
          });

          client.on('user-unpublished', (remoteUser, mediaType) => {
            if (mediaType === 'video') {
              setRemoteVideoTracks((prev) => {
                const copy = { ...prev };
                delete copy[remoteUser.uid];
                return copy;
              });
            }
          });

          client.on('user-left', (remoteUser) => {
            remoteUsersMapRef.current.delete(remoteUser.uid);
            setRemoteVideoTracks((prev) => {
              const copy = { ...prev };
              delete copy[remoteUser.uid];
              return copy;
            });
            setRemoteStreams((prev) => {
              const copy = { ...prev };
              delete copy[remoteUser.uid];
              return copy;
            });
          });

          joinedAgoraUid = await client.join(resolvedAppId, resolvedChannel, resolvedToken, resolvedUid);
          const toPublish = [audioTrack, videoTrack].filter(Boolean);
          if (toPublish.length > 0) {
            await client.publish(toPublish);
          }
          setAgoraMode(resolvedToken ? 'token' : 'app-id-only');
        } catch (err) {
          console.error('[Agora RTC] Join error:', err);
          setAgoraMode('error');
          setMediaError(`Agora RTC connection notice: ${err.message || 'Check AGORA_APP_ID'}`);
        }
      } else {
        setAgoraMode('unconfigured');
      }

      // 3. Load previous chat messages
      try {
        const msgRes = await meetingAPI.getMessages(meetingId);
        if (!cancelled) {
          setMessages(msgRes.data.messages || []);
        }
      } catch {
        // Ignore
      }

      // 4. Connect Socket.IO for presence, chat, file sharing, waiting room & host controls
      const token =
        localStorage.getItem('meetspace_token') || sessionStorage.getItem('meetspace_guest_token');
      const socket = io(import.meta.env.VITE_API_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setSelfSocketId(socket.id);
        socket.emit(
          'join-room',
          {
            meetingId,
            agoraUid: joinedAgoraUid,
            audioEnabled: audioEnabledRef.current,
            videoEnabled: videoEnabledRef.current,
          },
          (ack) => {
            if (cancelled) return;
            if (!ack?.ok) {
              onToastRef.current?.(ack?.error || 'Could not enter meeting room.', 'error');
              return;
            }
            setConnected(true);
            setIsHost(Boolean(ack.isHost));
            setIsLocked(Boolean(ack.isLocked));
            setRequiresApproval(Boolean(ack.requiresApproval));
            setAllowGuestJoin(ack.allowGuestJoin !== false);
            setParticipants(ack.participants || []);
            setPendingRequests(ack.pendingRequests || []);
          }
        );
      });

      socket.on('user-joined', ({ participant }) => {
        setParticipants((prev) => {
          if (prev.some((p) => p.socketId === participant.socketId)) return prev;
          return [...prev, participant];
        });
        onToastRef.current?.(`${participant.name} joined the meeting`, 'info');
      });

      socket.on('user-left', ({ socketId, name }) => {
        setParticipants((prev) => prev.filter((p) => p.socketId !== socketId));
        if (name) {
          onToastRef.current?.(`${name} left the meeting`, 'info');
        }
      });

      socket.on('join-request-received', (reqItem) => {
        setPendingRequests((prev) =>
          prev.some((r) => r.participantId === reqItem.participantId) ? prev : [...prev, reqItem]
        );
        onToastRef.current?.(`${reqItem.name} is requesting to join the meeting.`, 'info');
      });

      socket.on('join-request-resolved', ({ participantId }) => {
        setPendingRequests((prev) => prev.filter((r) => r.participantId !== participantId));
      });

      socket.on(
        'participant-media-updated',
        ({ socketId, audioEnabled: a, videoEnabled: v, screenSharing: s, agoraUid }) => {
          setParticipants((prev) =>
            prev.map((p) =>
              p.socketId === socketId
                ? {
                    ...p,
                    audioEnabled: a,
                    videoEnabled: v,
                    screenSharing: s,
                    agoraUid: agoraUid || p.agoraUid,
                  }
                : p
            )
          );
        }
      );

      socket.on('participant-hand-updated', ({ socketId, name, handRaised: hr }) => {
        setParticipants((prev) =>
          prev.map((p) => (p.socketId === socketId ? { ...p, handRaised: hr } : p))
        );
        if (hr && socketId !== socket.id) {
          onToastRef.current?.(`${name} raised their hand`, 'info');
        }
      });

      socket.on('new-chat-message', (msg) => {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      });

      socket.on('force-mute', async ({ by }) => {
        if (localAudioTrackRef.current) {
          await localAudioTrackRef.current.setEnabled(false).catch(() => {});
        }
        if (localStreamRef.current) {
          localStreamRef.current.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
        }
        audioEnabledRef.current = false;
        setAudioEnabled(false);
        onToastRef.current?.(`You were muted by host (${by}).`, 'info');
      });

      socket.on('meeting-lock-changed', ({ isLocked: locked }) => {
        setIsLocked(locked);
        onToastRef.current?.(locked ? 'Meeting locked by host.' : 'Meeting unlocked by host.', 'info');
      });

      socket.on('meeting-settings-changed', (settings) => {
        if (typeof settings.isLocked === 'boolean') setIsLocked(settings.isLocked);
        if (typeof settings.requiresApproval === 'boolean') setRequiresApproval(settings.requiresApproval);
        if (typeof settings.allowGuestJoin === 'boolean') setAllowGuestJoin(settings.allowGuestJoin);
      });

      socket.on('recording-status-changed', ({ participantName, isRecording }) => {
        setRemoteRecordingBy(isRecording ? participantName : null);
        if (isRecording) {
          onToastRef.current?.(`${participantName} started recording the meeting.`, 'info');
        }
      });

      socket.on('removed-from-meeting', ({ removedBy }) => {
        onRemovedRef.current?.(removedBy);
      });

      socket.on('meeting-ended', ({ endedBy }) => {
        onMeetingEndedRef.current?.(endedBy);
      });
    }

    initRoom();

    return () => {
      cancelled = true;
      if (socketRef.current) {
        socketRef.current.emit('leave-room');
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      if (agoraClientRef.current) {
        agoraClientRef.current.leave().catch(() => {});
        agoraClientRef.current = null;
      }
      if (localAudioTrackRef.current) {
        localAudioTrackRef.current.stop();
        localAudioTrackRef.current.close();
        localAudioTrackRef.current = null;
      }
      if (localVideoTrackRef.current) {
        localVideoTrackRef.current.stop();
        localVideoTrackRef.current.close();
        localVideoTrackRef.current = null;
      }
      if (screenTrackRef.current) {
        screenTrackRef.current.stop();
        screenTrackRef.current.close();
        screenTrackRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
    };
  }, [meetingId, principal, agoraConfig, rebuildLocalStream]);

  const toggleAudio = useCallback(async () => {
    const next = !audioEnabledRef.current;
    if (localAudioTrackRef.current) {
      await localAudioTrackRef.current.setEnabled(next);
      audioEnabledRef.current = next;
      setAudioEnabled(next);
    } else if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
      audioEnabledRef.current = next;
      setAudioEnabled(next);
    } else {
      onToastRef.current?.('No microphone available.', 'error');
      return;
    }

    socketRef.current?.emit('media-state-change', {
      meetingId,
      audioEnabled: next,
    });
  }, [meetingId]);

  const toggleVideo = useCallback(async () => {
    const next = !videoEnabledRef.current;
    if (localVideoTrackRef.current) {
      await localVideoTrackRef.current.setEnabled(next);
      videoEnabledRef.current = next;
      setVideoEnabled(next);
    } else if (localStreamRef.current && localStreamRef.current.getVideoTracks().length > 0) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
      videoEnabledRef.current = next;
      setVideoEnabled(next);
    } else {
      onToastRef.current?.('No camera available.', 'error');
      return;
    }

    socketRef.current?.emit('media-state-change', {
      meetingId,
      videoEnabled: next,
    });
  }, [meetingId]);

  const stopScreenShare = useCallback(async () => {
    const client = agoraClientRef.current;
    if (screenTrackRef.current) {
      if (client) {
        await client.unpublish(screenTrackRef.current).catch(() => {});
      }
      screenTrackRef.current.stop();
      screenTrackRef.current.close();
      screenTrackRef.current = null;
    }

    if (client && localVideoTrackRef.current && videoEnabledRef.current) {
      await client.publish(localVideoTrackRef.current).catch(() => {});
    }

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }

    setDisplayStream(null);
    setScreenSharing(false);

    socketRef.current?.emit('media-state-change', {
      meetingId,
      screenSharing: false,
      videoEnabled: videoEnabledRef.current,
    });
  }, [meetingId]);

  const screenShareSupported =
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function';

  const startScreenShare = useCallback(async () => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      onToastRef.current?.(
        'Screen sharing requires localhost (http://localhost:5173) or HTTPS.',
        'error'
      );
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      onToastRef.current?.(
        'Screen sharing is restricted by this mobile browser. Use desktop Chrome/Edge on localhost or share files/images in Chat.',
        'error'
      );
      return;
    }

    const notifyShareError = (err) => {
      const name = err?.name || '';
      const msg = String(err?.message || '');
      if (name === 'NotSupportedError' || msg.includes('getDisplayMedia')) {
        onToastRef.current?.(
          'Screen sharing is restricted by this browser. Use desktop Chrome/Edge on localhost or share files in Chat.',
          'error'
        );
      } else if (name === 'SecurityError') {
        onToastRef.current?.(
          'Screen sharing requires localhost or HTTPS.',
          'error'
        );
      } else if (name === 'NotAllowedError' || name === 'AbortError' || msg.includes('Permission denied')) {
        onToastRef.current?.('Screen sharing cancelled.', 'info');
      } else {
        onToastRef.current?.(msg || 'Unable to start screen sharing.', 'error');
      }
    };

    const client = agoraClientRef.current;
    if (client) {
      let scrTrack = null;
      try {
        try {
          scrTrack = await AgoraRTC.createScreenVideoTrack({ encoderConfig: '1080p_1' }, 'disable');
        } catch (primaryErr) {
          // Retry with relaxed browser constraints if 1080p_1 / cursor constraints are rejected
          if (primaryErr?.name === 'NotAllowedError' || primaryErr?.name === 'AbortError') {
            throw primaryErr;
          }
          const rawStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          });
          const rawTrack = rawStream.getVideoTracks()[0];
          scrTrack = AgoraRTC.createCustomVideoTrack({ mediaStreamTrack: rawTrack });
        }

        screenTrackRef.current = scrTrack;
        if (localVideoTrackRef.current) {
          await client.unpublish(localVideoTrackRef.current).catch(() => {});
        }
        await client.publish(scrTrack);

        const mediaStream = scrTrack.getMediaStreamTrack
          ? new MediaStream([scrTrack.getMediaStreamTrack()])
          : null;
        if (mediaStream) {
          screenStreamRef.current = mediaStream;
          setDisplayStream(mediaStream);
        }
        setScreenSharing(true);

        scrTrack.on('track-ended', () => {
          stopScreenShare();
        });

        socketRef.current?.emit('media-state-change', {
          meetingId,
          screenSharing: true,
        });
        return;
      } catch (err) {
        if (scrTrack) {
          scrTrack.stop();
          scrTrack.close();
          screenTrackRef.current = null;
        }
        notifyShareError(err);
        return;
      }
    }

    try {
      const scrStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = scrStream.getVideoTracks()[0];
      screenStreamRef.current = scrStream;
      setDisplayStream(scrStream);
      setScreenSharing(true);

      screenTrack.onended = () => {
        stopScreenShare();
      };

      socketRef.current?.emit('media-state-change', {
        meetingId,
        screenSharing: true,
      });
    } catch (err) {
      notifyShareError(err);
    }
  }, [meetingId, stopScreenShare]);

  const toggleScreenShare = useCallback(() => {
    if (screenSharing) {
      stopScreenShare();
    } else {
      startScreenShare();
    }
  }, [screenSharing, startScreenShare, stopScreenShare]);

  const toggleRaiseHand = useCallback(() => {
    const next = !handRaised;
    setHandRaised(next);
    socketRef.current?.emit('raise-hand', { meetingId, handRaised: next });
  }, [handRaised, meetingId]);

  const sendChatMessage = useCallback(
    (text) =>
      new Promise((resolve) => {
        if (!socketRef.current || !text.trim()) {
          resolve(false);
          return;
        }
        socketRef.current.emit('send-chat-message', { meetingId, text }, (ack) => {
          resolve(Boolean(ack?.ok));
        });
      }),
    [meetingId]
  );

  const sendChatFile = useCallback(
    async (file, caption = '') => {
      if (!file) return false;
      try {
        await meetingAPI.uploadFile(meetingId, file, caption);
        return true;
      } catch (err) {
        onToastRef.current?.(err.response?.data?.message || 'File upload failed.', 'error');
        return false;
      }
    },
    [meetingId]
  );

  const notifyRecordingStatus = useCallback(
    (isRecording) => {
      socketRef.current?.emit('recording-status', { meetingId, isRecording });
    },
    [meetingId]
  );

  // Host Controls
  const hostApproveParticipant = useCallback(
    async (participantId) => {
      try {
        await meetingAPI.approveParticipant(meetingId, participantId);
        setPendingRequests((prev) => prev.filter((r) => r.participantId !== participantId));
        onToastRef.current?.('Participant approved to enter.', 'success');
      } catch (err) {
        onToastRef.current?.(err.response?.data?.message || 'Could not approve participant.', 'error');
      }
    },
    [meetingId]
  );

  const hostRejectParticipant = useCallback(
    async (participantId) => {
      try {
        await meetingAPI.rejectParticipant(meetingId, participantId);
        setPendingRequests((prev) => prev.filter((r) => r.participantId !== participantId));
        onToastRef.current?.('Join request declined.', 'info');
      } catch (err) {
        onToastRef.current?.(err.response?.data?.message || 'Could not decline participant.', 'error');
      }
    },
    [meetingId]
  );

  const hostMuteParticipant = useCallback(
    (targetSocketId) => {
      socketRef.current?.emit('host-mute-participant', { meetingId, targetSocketId });
    },
    [meetingId]
  );

  const hostMuteAll = useCallback(() => {
    socketRef.current?.emit('host-mute-all', { meetingId });
    onToastRef.current?.('Muted all participants.', 'info');
  }, [meetingId]);

  const hostRemoveParticipant = useCallback(
    (targetSocketId) => {
      socketRef.current?.emit('host-remove-participant', { meetingId, targetSocketId });
    },
    [meetingId]
  );

  const hostEndMeeting = useCallback(
    () =>
      new Promise((resolve) => {
        if (!socketRef.current) {
          resolve(false);
          return;
        }
        socketRef.current.emit('host-end-meeting', { meetingId }, (ack) => {
          resolve(Boolean(ack?.ok));
        });
      }),
    [meetingId]
  );

  const hostToggleLock = useCallback(async () => {
    try {
      const { data } = await meetingAPI.toggleLock(meetingId);
      setIsLocked(data.isLocked);
    } catch (err) {
      onToastRef.current?.(err.response?.data?.message || 'Could not update lock status.', 'error');
    }
  }, [meetingId]);

  const hostUpdateSettings = useCallback(
    async (settings) => {
      try {
        const { data } = await meetingAPI.updateSettings(meetingId, settings);
        setIsLocked(data.isLocked);
        setRequiresApproval(data.requiresApproval);
        setAllowGuestJoin(data.allowGuestJoin);
        onToastRef.current?.('Access settings updated.', 'success');
      } catch (err) {
        onToastRef.current?.(err.response?.data?.message || 'Could not update access settings.', 'error');
      }
    },
    [meetingId]
  );

  return {
    connected,
    agoraMode,
    selfSocketId,
    participants,
    pendingRequests,
    remoteStreams,
    remoteVideoTracks,
    localStream,
    localVideoTrack,
    displayStream,
    messages,
    audioEnabled,
    videoEnabled,
    screenSharing,
    screenShareSupported,
    handRaised,
    isHost,
    isLocked,
    requiresApproval,
    allowGuestJoin,
    remoteRecordingBy,
    mediaError,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
    toggleRaiseHand,
    sendChatMessage,
    sendChatFile,
    notifyRecordingStatus,
    hostApproveParticipant,
    hostRejectParticipant,
    hostMuteParticipant,
    hostMuteAll,
    hostRemoveParticipant,
    hostEndMeeting,
    hostToggleLock,
    hostUpdateSettings,
  };
}
