const Meeting = require('../models/Meeting');
const MeetingParticipant = require('../models/MeetingParticipant');
const ChatMessage = require('../models/ChatMessage');
const { verifySocketToken } = require('../middleware/auth');
const { normalizeMeetingId } = require('../utils/generateMeetingId');

// Map<meetingId, Map<socketId, participantState>>
const rooms = new Map();

function getRoomParticipants(meetingId) {
  const room = rooms.get(meetingId);
  if (!room) return [];
  return Array.from(room.values());
}

async function cleanupSocketFromRooms(io, socket) {
  const meetingId = socket.currentMeetingId;
  if (!meetingId) return;

  const room = rooms.get(meetingId);
  if (room) {
    const leavingParticipant = room.get(socket.id);
    room.delete(socket.id);
    if (room.size === 0) {
      rooms.delete(meetingId);
    }

    if (leavingParticipant) {
      io.to(meetingId).emit('user-left', {
        socketId: socket.id,
        userId: leavingParticipant.userId,
        agoraUid: leavingParticipant.agoraUid,
        name: leavingParticipant.name,
      });
    }
  }

  socket.leave(meetingId);
  socket.currentMeetingId = null;

  try {
    const meeting = await Meeting.findOne({ meetingId });
    const principal = socket.user;
    if (meeting && principal) {
      const now = new Date();
      const record = meeting.participants.find((p) =>
        principal.isGuest ? p.guestId === principal.guestId : p.user && p.user.toString() === principal.id
      );
      if (record) {
        record.leftAt = now;
        record.status = 'left';
        await meeting.save();
      }

      const query = principal.isGuest
        ? { meetingId, guestId: principal.guestId }
        : { meetingId, user: principal._id };
      const participantDoc = await MeetingParticipant.findOne(query);
      if (participantDoc && participantDoc.status === 'joined') {
        participantDoc.leftAt = now;
        participantDoc.status = 'left';
        await participantDoc.save();
      }
    }
  } catch (err) {
    console.error('[Socket] Error updating leave time:', err.message);
  }
}

function registerSocketHandlers(io) {
  io.removePrincipalFromRoom = async ({ meetingId, principalId, removedBy }) => {
    const normalizedId = normalizeMeetingId(meetingId);
    const room = rooms.get(normalizedId);
    if (!room) return;

    for (const [sockId, participant] of room.entries()) {
      if (participant.userId === String(principalId)) {
        room.delete(sockId);
        io.to(sockId).emit('removed-from-meeting', {
          meetingId: normalizedId,
          removedBy,
        });
        const targetSocket = io.sockets.sockets.get(sockId);
        if (targetSocket) {
          targetSocket.leave(normalizedId);
          targetSocket.currentMeetingId = null;
        }
        io.to(normalizedId).emit('user-left', {
          socketId: sockId,
          userId: participant.userId,
          agoraUid: participant.agoraUid,
          name: participant.name,
        });
      }
    }
  };

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');
      const principal = await verifySocketToken(token);
      socket.user = principal;
      return next();
    } catch {
      return next(new Error('Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('join-waiting-room', async ({ meetingId: rawId }, ack) => {
      try {
        const meetingId = normalizeMeetingId(rawId);
        if (!meetingId) {
          if (ack) ack({ ok: false, error: 'Invalid meeting ID' });
          return;
        }
        const waitingChannel = `waiting:${meetingId}:${socket.user.id}`;
        socket.join(waitingChannel);
        socket.join(meetingId);
        if (ack) ack({ ok: true });
      } catch {
        if (ack) ack({ ok: false });
      }
    });

    socket.on('join-room', async (payload, ack) => {
      try {
        const meetingId = normalizeMeetingId(payload?.meetingId);
        if (!meetingId) {
          if (ack) ack({ ok: false, error: 'Invalid meeting ID' });
          return;
        }

        const meeting = await Meeting.findOne({ meetingId });
        if (!meeting) {
          if (ack) ack({ ok: false, error: 'Meeting not found' });
          return;
        }
        if (meeting.status === 'ended') {
          if (ack) ack({ ok: false, error: 'This meeting has already ended' });
          return;
        }

        const principal = socket.user;
        const isHost = !principal.isGuest && meeting.host.toString() === principal.id;

        if (meeting.isLocked && !isHost) {
          if (ack) ack({ ok: false, error: 'This meeting is locked by the host' });
          return;
        }

        const participantQuery = principal.isGuest
          ? { meetingId, guestId: principal.guestId }
          : { meetingId, user: principal._id };
        const participantDoc = await MeetingParticipant.findOne(participantQuery);

        if (!isHost && (meeting.requiresApproval || principal.isGuest)) {
          if (!participantDoc || (participantDoc.status !== 'approved' && participantDoc.status !== 'joined')) {
            if (ack) ack({ ok: false, pendingApproval: true, error: 'Waiting for host approval' });
            return;
          }
        }

        if (participantDoc && participantDoc.status === 'removed' && !isHost) {
          if (ack) {
            ack({ ok: false, error: 'You were removed from this meeting by the host and cannot rejoin.' });
          }
          return;
        }

        if (participantDoc && participantDoc.status === 'rejected' && !isHost) {
          if (ack) ack({ ok: false, error: 'Your request to join was declined by the host' });
          return;
        }

        if (socket.currentMeetingId && socket.currentMeetingId !== meetingId) {
          await cleanupSocketFromRooms(io, socket);
        }

        if (!rooms.has(meetingId)) {
          rooms.set(meetingId, new Map());
        }
        const room = rooms.get(meetingId);

        // Remove stale duplicate socket for same user/guest
        for (const [existingSocketId, existingParticipant] of room.entries()) {
          if (existingParticipant.userId === principal.id && existingSocketId !== socket.id) {
            room.delete(existingSocketId);
            io.to(meetingId).emit('user-left', {
              socketId: existingSocketId,
              userId: existingParticipant.userId,
              agoraUid: existingParticipant.agoraUid,
              name: existingParticipant.name,
            });
          }
        }

        const agoraUid = payload?.agoraUid ? Number(payload.agoraUid) : participantDoc?.agoraUid || null;

        const participantState = {
          socketId: socket.id,
          userId: principal.id,
          agoraUid,
          name: principal.name,
          email: principal.email || '',
          avatarColor: principal.avatarColor || '#4f46e5',
          isGuest: Boolean(principal.isGuest),
          role: isHost ? 'host' : principal.isGuest ? 'guest' : 'participant',
          audioEnabled: payload?.audioEnabled !== false,
          videoEnabled: payload?.videoEnabled !== false,
          screenSharing: false,
          handRaised: false,
        };

        const existingParticipants = getRoomParticipants(meetingId);
        room.set(socket.id, participantState);
        socket.currentMeetingId = meetingId;
        socket.join(meetingId);

        const now = new Date();
        if (participantDoc) {
          participantDoc.status = 'joined';
          participantDoc.leftAt = null;
          if (agoraUid) participantDoc.agoraUid = agoraUid;
          await participantDoc.save();
        }

        const existingDbParticipant = meeting.participants.find((p) =>
          principal.isGuest ? p.guestId === principal.guestId : p.user && p.user.toString() === principal.id
        );
        if (existingDbParticipant) {
          existingDbParticipant.leftAt = null;
          existingDbParticipant.status = 'joined';
          existingDbParticipant.name = principal.name;
          if (agoraUid) existingDbParticipant.agoraUid = agoraUid;
        } else {
          meeting.participants.push({
            user: principal.isGuest ? null : principal._id,
            guestId: principal.isGuest ? principal.guestId : null,
            isGuest: Boolean(principal.isGuest),
            name: principal.name,
            email: principal.email || '',
            role: participantState.role,
            status: 'joined',
            agoraUid,
            joinedAt: now,
          });
        }

        if (meeting.status === 'scheduled') {
          meeting.status = 'active';
          meeting.startedAt = now;
        }
        await meeting.save();

        socket.to(meetingId).emit('user-joined', {
          participant: participantState,
        });

        let pendingRequests = [];
        if (isHost) {
          const pendingDocs = await MeetingParticipant.find({ meetingId, status: 'pending' });
          pendingRequests = pendingDocs.map((doc) => ({
            participantId: doc._id.toString(),
            meetingId,
            name: doc.name,
            email: doc.email,
            isGuest: doc.isGuest,
            avatarColor: doc.avatarColor,
            requestedAt: doc.joinedAt || doc.createdAt,
          }));
        }

        if (ack) {
          ack({
            ok: true,
            self: participantState,
            participants: existingParticipants,
            isLocked: meeting.isLocked,
            requiresApproval: meeting.requiresApproval,
            allowGuestJoin: meeting.allowGuestJoin !== false,
            isHost,
            pendingRequests,
          });
        }
      } catch (err) {
        console.error('[Socket] join-room error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to join meeting room' });
      }
    });

    // Media & UI Status
    socket.on('media-state-change', ({ meetingId, audioEnabled, videoEnabled, screenSharing, agoraUid }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const room = rooms.get(normalizedId);
      if (!room || !room.has(socket.id)) return;

      const current = room.get(socket.id);
      if (typeof audioEnabled === 'boolean') current.audioEnabled = audioEnabled;
      if (typeof videoEnabled === 'boolean') current.videoEnabled = videoEnabled;
      if (typeof screenSharing === 'boolean') current.screenSharing = screenSharing;
      if (agoraUid) current.agoraUid = Number(agoraUid);

      io.to(normalizedId).emit('participant-media-updated', {
        socketId: socket.id,
        userId: current.userId,
        agoraUid: current.agoraUid,
        audioEnabled: current.audioEnabled,
        videoEnabled: current.videoEnabled,
        screenSharing: current.screenSharing,
      });
    });

    socket.on('raise-hand', ({ meetingId, handRaised }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const room = rooms.get(normalizedId);
      if (!room || !room.has(socket.id)) return;

      const current = room.get(socket.id);
      current.handRaised = Boolean(handRaised);

      io.to(normalizedId).emit('participant-hand-updated', {
        socketId: socket.id,
        userId: current.userId,
        name: current.name,
        handRaised: current.handRaised,
      });
    });

    socket.on('recording-status', ({ meetingId, isRecording }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      if (!normalizedId) return;
      io.to(normalizedId).emit('recording-status-changed', {
        socketId: socket.id,
        participantName: socket.user.name,
        isRecording: Boolean(isRecording),
      });
    });

    // Real-time Chat
    socket.on('send-chat-message', async ({ meetingId, text }, ack) => {
      try {
        const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
        const trimmedText = typeof text === 'string' ? text.trim() : '';
        if (!normalizedId || !trimmedText) {
          if (ack) ack({ ok: false, error: 'Message cannot be empty' });
          return;
        }

        const principal = socket.user;
        const meeting = await Meeting.findOne({ meetingId: normalizedId });
        if (!meeting) {
          if (ack) ack({ ok: false, error: 'Meeting not found' });
          return;
        }
        const isHost = !principal.isGuest && meeting.host.toString() === principal.id;
        if (!isHost) {
          const participantQuery = principal.isGuest
            ? { meetingId: normalizedId, guestId: principal.guestId }
            : { meetingId: normalizedId, user: principal._id };
          const participantDoc = await MeetingParticipant.findOne(participantQuery);
          if (!participantDoc || !['approved', 'joined'].includes(participantDoc.status)) {
            if (ack) ack({ ok: false, error: 'You are not authorized to send messages in this room' });
            return;
          }
        }

        const message = await ChatMessage.create({
          meetingId: normalizedId,
          sender: principal.isGuest ? null : principal._id,
          senderGuestId: principal.isGuest ? principal.guestId : null,
          senderName: principal.name,
          senderAvatarColor: principal.avatarColor || '#4f46e5',
          text: trimmedText.slice(0, 2000),
          type: 'chat',
        });

        await Meeting.updateOne(
          { meetingId: normalizedId },
          { $inc: { messageCount: 1 } }
        );

        const payload = {
          id: message._id.toString(),
          meetingId: message.meetingId,
          senderId: principal.id,
          senderName: message.senderName,
          senderAvatarColor: message.senderAvatarColor,
          text: message.text,
          type: message.type,
          fileUrl: '',
          fileName: '',
          fileSize: 0,
          fileType: '',
          createdAt: message.createdAt,
        };

        io.to(normalizedId).emit('new-chat-message', payload);
        if (ack) ack({ ok: true, message: payload });
      } catch (err) {
        console.error('[Socket] send-chat-message error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to send message' });
      }
    });

    // Host Controls
    socket.on('host-mute-participant', async ({ meetingId, targetSocketId }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const meeting = await Meeting.findOne({ meetingId: normalizedId });
      if (!meeting || socket.user.isGuest || meeting.host.toString() !== socket.user.id) return;

      const room = rooms.get(normalizedId);
      if (!room || !room.has(targetSocketId)) return;
      const target = room.get(targetSocketId);
      target.audioEnabled = false;

      io.to(targetSocketId).emit('force-mute', { by: socket.user.name });
      io.to(normalizedId).emit('participant-media-updated', {
        socketId: targetSocketId,
        userId: target.userId,
        agoraUid: target.agoraUid,
        audioEnabled: false,
        videoEnabled: target.videoEnabled,
        screenSharing: target.screenSharing,
      });
    });

    socket.on('host-mute-all', async ({ meetingId }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const meeting = await Meeting.findOne({ meetingId: normalizedId });
      if (!meeting || socket.user.isGuest || meeting.host.toString() !== socket.user.id) return;

      const room = rooms.get(normalizedId);
      if (!room) return;

      for (const [peerSocketId, participant] of room.entries()) {
        if (peerSocketId !== socket.id) {
          participant.audioEnabled = false;
          io.to(peerSocketId).emit('force-mute', { by: socket.user.name });
          io.to(normalizedId).emit('participant-media-updated', {
            socketId: peerSocketId,
            userId: participant.userId,
            agoraUid: participant.agoraUid,
            audioEnabled: false,
            videoEnabled: participant.videoEnabled,
            screenSharing: participant.screenSharing,
          });
        }
      }
    });

    socket.on('host-remove-participant', async ({ meetingId, targetSocketId }, ack) => {
      try {
        const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
        const meeting = await Meeting.findOne({ meetingId: normalizedId });
        if (!meeting || socket.user.isGuest || meeting.host.toString() !== socket.user.id) {
          if (ack) ack({ ok: false, error: 'Only host can remove participants' });
          return;
        }

        const room = rooms.get(normalizedId);
        if (!room || !room.has(targetSocketId)) {
          if (ack) ack({ ok: false, error: 'Participant not currently connected' });
          return;
        }

        const target = room.get(targetSocketId);
        room.delete(targetSocketId);

        const now = new Date();
        const participantQuery = target.isGuest
          ? { meetingId: normalizedId, guestId: target.userId }
          : { meetingId: normalizedId, user: target.userId };
        const participantDoc = await MeetingParticipant.findOne(participantQuery);
        if (participantDoc) {
          participantDoc.status = 'removed';
          participantDoc.leftAt = now;
          await participantDoc.save();
        }

        const embedded = meeting.participants.find((p) =>
          target.isGuest ? p.guestId === target.userId : p.user && p.user.toString() === target.userId
        );
        if (embedded) {
          embedded.status = 'removed';
          embedded.leftAt = now;
          await meeting.save();
        }

        io.to(targetSocketId).emit('removed-from-meeting', {
          meetingId: normalizedId,
          removedBy: socket.user.name,
        });

        const targetSocket = io.sockets.sockets.get(targetSocketId);
        if (targetSocket) {
          targetSocket.leave(normalizedId);
          targetSocket.currentMeetingId = null;
        }

        io.to(normalizedId).emit('user-left', {
          socketId: targetSocketId,
          userId: target.userId,
          agoraUid: target.agoraUid,
          name: target.name,
        });

        if (ack) ack({ ok: true });
      } catch (err) {
        console.error('[Socket] host-remove-participant error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to remove participant' });
      }
    });

    socket.on('host-end-meeting', async ({ meetingId }, ack) => {
      try {
        const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
        const meeting = await Meeting.findOne({ meetingId: normalizedId });
        if (!meeting || socket.user.isGuest || meeting.host.toString() !== socket.user.id) {
          if (ack) ack({ ok: false, error: 'Only host can end the meeting' });
          return;
        }

        const now = new Date();
        meeting.status = 'ended';
        meeting.endedAt = now;
        meeting.durationSeconds = Math.max(
          1,
          Math.round((now.getTime() - new Date(meeting.startedAt).getTime()) / 1000)
        );
        meeting.participants.forEach((p) => {
          if (!p.leftAt) p.leftAt = now;
          if (p.status === 'joined') p.status = 'left';
        });
        await meeting.save();

        io.to(normalizedId).emit('meeting-ended', {
          meetingId: normalizedId,
          endedBy: socket.user.name,
          endedAt: now,
        });

        rooms.delete(normalizedId);
        if (ack) ack({ ok: true });
      } catch (err) {
        console.error('[Socket] host-end-meeting error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to end meeting' });
      }
    });

    socket.on('leave-room', async () => {
      await cleanupSocketFromRooms(io, socket);
    });

    socket.on('disconnect', async () => {
      await cleanupSocketFromRooms(io, socket);
    });
  });
}

module.exports = { registerSocketHandlers };
