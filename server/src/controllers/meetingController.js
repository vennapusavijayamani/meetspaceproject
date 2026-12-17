const path = require('path');
const fs = require('fs');
const Meeting = require('../models/Meeting');
const MeetingParticipant = require('../models/MeetingParticipant');
const MeetingInvitation = require('../models/MeetingInvitation');
const ChatMessage = require('../models/ChatMessage');
const File = require('../models/File');
const { uploadsDir } = require('../middleware/upload');
const { assertAuthorizedMeetingAccess } = require('./fileController');
const { generateMeetingId, normalizeMeetingId } = require('../utils/generateMeetingId');
const { generateAgoraRtcCredentials } = require('../utils/agoraToken');
const { sendMeetingInvitationEmail } = require('../utils/emailService');
const { signGuestToken } = require('../middleware/auth');

function makeNumericUid(seedStr) {
  let hash = 0;
  const str = String(seedStr || Date.now());
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % 900000000;
  }
  return Math.abs(hash) + 10000;
}

function sanitizeMessage(m) {
  return {
    id: m._id.toString(),
    meetingId: m.meetingId,
    senderId: m.sender ? m.sender.toString() : m.senderGuestId || 'system',
    senderName: m.senderName,
    senderAvatarColor: m.senderAvatarColor,
    text: m.text,
    type: m.type,
    fileId: m.fileId || (m.file ? m.file.toString() : ''),
    fileUrl: m.fileUrl || '',
    fileName: m.fileName || '',
    fileSize: m.fileSize || 0,
    fileType: m.fileType || '',
    createdAt: m.createdAt,
  };
}

function sanitizeMeeting(meeting, currentUserId, { includeHostDetails = false } = {}) {
  const hostId = meeting.host?._id ? meeting.host._id.toString() : meeting.host.toString();
  const isHost = currentUserId ? hostId === currentUserId.toString() : false;

  const base = {
    id: meeting._id.toString(),
    meetingId: meeting.meetingId,
    title: meeting.title,
    description: meeting.description,
    hostId,
    hostName: meeting.hostName,
    isHost,
    meetingType: meeting.meetingType || 'instant',
    scheduledAt: meeting.scheduledAt || null,
    durationMinutes: meeting.durationMinutes || 60,
    hasPasscode: Boolean(meeting.passcode),
    isLocked: Boolean(meeting.isLocked),
    requiresApproval: Boolean(meeting.requiresApproval),
    allowGuestJoin: meeting.allowGuestJoin !== false,
    agoraChannelName: meeting.agoraChannelName || meeting.meetingId,
    status: meeting.status,
    participants: meeting.participants || [],
    participantCount: (meeting.participants || []).length,
    startedAt: meeting.startedAt,
    endedAt: meeting.endedAt,
    durationSeconds: meeting.durationSeconds,
    messageCount: meeting.messageCount,
    createdAt: meeting.createdAt,
  };

  if (includeHostDetails && isHost) {
    base.passcode = meeting.passcode || '';
  }

  return base;
}

async function sendInvitationsForMeeting({ meeting, emails, inviter }) {
  const clientBaseUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const joinLink = `${clientBaseUrl}/join/${meeting.meetingId}`;
  const cleanEmails = Array.from(
    new Set(
      (Array.isArray(emails) ? emails : [])
        .map((e) => String(e || '').trim().toLowerCase())
        .filter((e) => /^\S+@\S+\.\S+$/.test(e))
    )
  );

  const results = [];
  for (const email of cleanEmails) {
    try {
      const delivery = await sendMeetingInvitationEmail({
        to: email,
        meeting,
        inviterName: inviter.name,
        joinLink,
      });

      const invitation = await MeetingInvitation.create({
        meeting: meeting._id,
        meetingId: meeting.meetingId,
        invitedBy: inviter._id,
        email,
        status: 'sent',
        sentAt: new Date(),
        previewUrl: delivery.previewUrl || '',
      });
      results.push({
        id: invitation._id.toString(),
        email,
        status: invitation.status,
        mode: delivery.mode,
        previewUrl: delivery.previewUrl || '',
      });
    } catch (err) {
      const invitation = await MeetingInvitation.create({
        meeting: meeting._id,
        meetingId: meeting.meetingId,
        invitedBy: inviter._id,
        email,
        status: 'failed',
        errorMessage: err.message,
      });
      results.push({
        id: invitation._id.toString(),
        email,
        status: 'failed',
        errorMessage: err.message,
      });
    }
  }
  return results;
}

exports.createMeeting = async (req, res, next) => {
  try {
    const {
      title,
      description,
      passcode,
      startImmediately = true,
      meetingType,
      scheduledAt,
      durationMinutes = 60,
      requiresApproval = false,
      allowGuestJoin = true,
      inviteEmails = [],
    } = req.body;

    const cleanTitle = title && title.trim() ? title.trim() : `${req.user.name}'s Meeting`;
    if (cleanTitle.length > 120) {
      return res.status(400).json({ message: 'Meeting title cannot exceed 120 characters.' });
    }

    const resolvedType =
      meetingType === 'scheduled' || (!startImmediately && scheduledAt) ? 'scheduled' : 'instant';

    let parsedScheduledAt = null;
    if (resolvedType === 'scheduled') {
      if (!scheduledAt) {
        return res.status(400).json({ message: 'Scheduled date and time are required.' });
      }
      parsedScheduledAt = new Date(scheduledAt);
      if (Number.isNaN(parsedScheduledAt.getTime())) {
        return res.status(400).json({ message: 'Please provide a valid scheduled date and time.' });
      }
    }

    let meetingId = generateMeetingId();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const collision = await Meeting.findOne({ meetingId }).select('_id');
      if (!collision) break;
      meetingId = generateMeetingId();
    }

    const now = new Date();
    const isInstant = resolvedType === 'instant' && startImmediately;
    const hostUid = makeNumericUid(req.user._id);

    const meeting = await Meeting.create({
      meetingId,
      title: cleanTitle,
      description: description ? description.trim().slice(0, 500) : '',
      host: req.user._id,
      hostName: req.user.name,
      meetingType: resolvedType,
      scheduledAt: parsedScheduledAt,
      durationMinutes: Math.min(1440, Math.max(5, Number(durationMinutes) || 60)),
      passcode: passcode ? passcode.trim().slice(0, 32) : '',
      requiresApproval: Boolean(requiresApproval),
      allowGuestJoin: allowGuestJoin !== false,
      agoraChannelName: meetingId,
      status: isInstant ? 'active' : 'scheduled',
      startedAt: isInstant ? now : parsedScheduledAt || now,
      participants: [
        {
          user: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: 'host',
          status: 'joined',
          agoraUid: hostUid,
          joinedAt: now,
        },
      ],
    });

    await MeetingParticipant.create({
      meeting: meeting._id,
      meetingId: meeting.meetingId,
      user: req.user._id,
      name: req.user.name,
      email: req.user.email,
      avatarColor: req.user.avatarColor,
      role: 'host',
      isGuest: false,
      status: 'joined',
      agoraUid: hostUid,
      joinedAt: now,
    });

    const invitations = await sendInvitationsForMeeting({
      meeting,
      emails: inviteEmails,
      inviter: req.user,
    });

    const clientBaseUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
    const shareLink = `${clientBaseUrl}/join/${meeting.meetingId}`;

    return res.status(201).json({
      message:
        resolvedType === 'scheduled'
          ? 'Meeting scheduled successfully.'
          : 'Meeting created successfully.',
      meeting: sanitizeMeeting(meeting, req.user._id, { includeHostDetails: true }),
      shareLink,
      invitations,
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMeetingById = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    if (!normalizedId) {
      return res.status(400).json({ message: 'Invalid meeting ID.' });
    }

    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found. Please check the Meeting ID or link.' });
    }

    const currentUserId = req.user?._id || null;
    const isHost = currentUserId && meeting.host.toString() === currentUserId.toString();

    let invitations = [];
    if (isHost) {
      const inviteDocs = await MeetingInvitation.find({ meetingId: normalizedId }).sort({ createdAt: -1 });
      invitations = inviteDocs.map((inv) => ({
        id: inv._id.toString(),
        email: inv.email,
        status: inv.status,
        sentAt: inv.sentAt,
        createdAt: inv.createdAt,
      }));
    }

    return res.json({
      meeting: sanitizeMeeting(meeting, currentUserId, { includeHostDetails: Boolean(isHost) }),
      invitations,
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }
    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can update this meeting.' });
    }

    const { title, description, scheduledAt, durationMinutes, passcode, requiresApproval, allowGuestJoin } =
      req.body;

    if (title !== undefined) {
      if (!String(title).trim()) {
        return res.status(400).json({ message: 'Meeting title cannot be empty.' });
      }
      meeting.title = String(title).trim().slice(0, 120);
    }
    if (description !== undefined) {
      meeting.description = String(description).trim().slice(0, 500);
    }
    if (scheduledAt !== undefined && scheduledAt !== null) {
      const dt = new Date(scheduledAt);
      if (Number.isNaN(dt.getTime())) {
        return res.status(400).json({ message: 'Invalid scheduled date and time.' });
      }
      meeting.scheduledAt = dt;
      if (meeting.status === 'scheduled') {
        meeting.startedAt = dt;
      }
    }
    if (durationMinutes !== undefined) {
      meeting.durationMinutes = Math.min(1440, Math.max(5, Number(durationMinutes) || 60));
    }
    if (passcode !== undefined) {
      meeting.passcode = String(passcode).trim().slice(0, 32);
    }
    if (requiresApproval !== undefined) {
      meeting.requiresApproval = Boolean(requiresApproval);
    }
    if (allowGuestJoin !== undefined) {
      meeting.allowGuestJoin = Boolean(allowGuestJoin);
    }

    await meeting.save();

    return res.json({
      message: 'Meeting updated successfully.',
      meeting: sanitizeMeeting(meeting, req.user._id, { includeHostDetails: true }),
    });
  } catch (err) {
    return next(err);
  }
};

exports.deleteMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }
    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can delete this meeting.' });
    }

    const files = await File.find({ meetingId: normalizedId });
    files.forEach((fileDoc) => {
      const target = path.resolve(uploadsDir, path.basename(fileDoc.storedName || fileDoc.path));
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    });

    await Promise.all([
      Meeting.deleteOne({ meetingId: normalizedId }),
      MeetingParticipant.deleteMany({ meetingId: normalizedId }),
      MeetingInvitation.deleteMany({ meetingId: normalizedId }),
      ChatMessage.deleteMany({ meetingId: normalizedId }),
      File.deleteMany({ meetingId: normalizedId }),
    ]);

    return res.json({ message: 'Meeting deleted successfully.' });
  } catch (err) {
    return next(err);
  }
};

exports.sendInvitations = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }
    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can send invitations.' });
    }

    const { emails = [] } = req.body;
    const invitations = await sendInvitationsForMeeting({
      meeting,
      emails,
      inviter: req.user,
    });

    if (invitations.length === 0) {
      return res.status(400).json({ message: 'Please provide at least one valid email address.' });
    }

    return res.status(201).json({
      message: `Processed ${invitations.length} invitation(s).`,
      invitations,
    });
  } catch (err) {
    return next(err);
  }
};

exports.joinMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const { passcode = '', guestName = '', guestEmail = '' } = req.body || {};

    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found. Please check the Meeting ID or link.' });
    }

    if (meeting.status === 'ended') {
      return res.status(410).json({ message: 'This meeting has already ended.' });
    }

    let principal = req.principal || null;
    let guestToken = null;
    let guestProfile = null;

    if (!principal) {
      if (!meeting.allowGuestJoin) {
        return res.status(401).json({
          message: 'Guest joining is disabled for this meeting. Please sign in to join.',
          authRequired: true,
        });
      }
      if (!guestName || guestName.trim().length < 2) {
        return res.status(400).json({
          message: 'Please enter your display name (at least 2 characters) to join as a guest.',
          guestNameRequired: true,
        });
      }
      const issued = signGuestToken({
        name: guestName,
        email: guestEmail,
        meetingId: normalizedId,
      });
      guestToken = issued.token;
      guestProfile = issued.guest;
      principal = {
        isGuest: true,
        id: issued.guest.guestId,
        guestId: issued.guest.guestId,
        name: issued.guest.name,
        email: issued.guest.email,
        avatarColor: issued.guest.avatarColor,
      };
    }

    const isHost = !principal.isGuest && meeting.host.toString() === principal.id;

    if (meeting.isLocked && !isHost) {
      return res.status(403).json({ message: 'This meeting is locked by the host.' });
    }

    if (meeting.passcode && !isHost && meeting.passcode !== String(passcode).trim()) {
      return res.status(403).json({ message: 'Incorrect meeting passcode.', passcodeRequired: true });
    }

    // Check or create participant record in MeetingParticipant collection
    const participantQuery = principal.isGuest
      ? { meetingId: normalizedId, guestId: principal.guestId }
      : { meetingId: normalizedId, user: principal._id };

    let participantDoc = await MeetingParticipant.findOne(participantQuery);

    if (!isHost && guestEmail && guestEmail.trim()) {
      const removedByEmail = await MeetingParticipant.findOne({
        meetingId: normalizedId,
        email: guestEmail.trim().toLowerCase(),
        status: 'removed',
      });
      if (removedByEmail) {
        return res.status(403).json({
          message: 'You were removed from this meeting by the host and cannot rejoin.',
          removedFromMeeting: true,
        });
      }
    }

    if (participantDoc && participantDoc.status === 'removed' && !isHost) {
      return res.status(403).json({
        message: 'You were removed from this meeting by the host and cannot rejoin.',
        removedFromMeeting: true,
      });
    }

    if (participantDoc && participantDoc.status === 'rejected' && !isHost) {
      return res.status(403).json({ message: 'Your request to join this meeting was declined by the host.' });
    }

    const needsWaitingRoom =
      !isHost &&
      (Boolean(meeting.requiresApproval) || Boolean(principal.isGuest)) &&
      (!participantDoc || (participantDoc.status !== 'approved' && participantDoc.status !== 'joined'));

    const now = new Date();
    const agoraUid = participantDoc?.agoraUid || makeNumericUid(principal.id);

    if (!participantDoc) {
      participantDoc = await MeetingParticipant.create({
        meeting: meeting._id,
        meetingId: normalizedId,
        user: principal.isGuest ? null : principal._id,
        guestId: principal.isGuest ? principal.guestId : null,
        isGuest: Boolean(principal.isGuest),
        name: principal.name,
        email: principal.email || '',
        avatarColor: principal.avatarColor || '#4f46e5',
        role: isHost ? 'host' : principal.isGuest ? 'guest' : 'participant',
        status: needsWaitingRoom ? 'pending' : 'joined',
        agoraUid,
        joinedAt: now,
      });
    } else {
      participantDoc.name = principal.name;
      participantDoc.leftAt = null;
      participantDoc.status = needsWaitingRoom ? 'pending' : 'joined';
      if (!participantDoc.agoraUid) participantDoc.agoraUid = agoraUid;
      await participantDoc.save();
    }

    if (needsWaitingRoom) {
      const io = req.app.get('io');
      if (io) {
        io.to(normalizedId).emit('join-request-received', {
          participantId: participantDoc._id.toString(),
          meetingId: normalizedId,
          name: participantDoc.name,
          email: participantDoc.email,
          isGuest: participantDoc.isGuest,
          avatarColor: participantDoc.avatarColor,
          requestedAt: now,
        });
      }

      return res.status(202).json({
        message: 'Waiting for host approval to enter the meeting.',
        pendingApproval: true,
        participantId: participantDoc._id.toString(),
        meeting: sanitizeMeeting(meeting, isHost ? principal.id : null),
        guestToken,
        guest: guestProfile,
      });
    }

    if (meeting.status === 'scheduled') {
      meeting.status = 'active';
      meeting.startedAt = now;
    }

    const existingEmbedded = meeting.participants.find((p) =>
      principal.isGuest
        ? p.guestId === principal.guestId
        : p.user && p.user.toString() === principal.id
    );

    if (existingEmbedded && existingEmbedded.status === 'removed' && !isHost) {
      return res.status(403).json({
        message: 'You were removed from this meeting by the host and cannot rejoin.',
        removedFromMeeting: true,
      });
    }

    if (existingEmbedded) {
      existingEmbedded.leftAt = null;
      existingEmbedded.name = principal.name;
      existingEmbedded.status = 'joined';
      existingEmbedded.agoraUid = agoraUid;
    } else {
      meeting.participants.push({
        user: principal.isGuest ? null : principal._id,
        guestId: principal.isGuest ? principal.guestId : null,
        isGuest: Boolean(principal.isGuest),
        name: principal.name,
        email: principal.email || '',
        role: isHost ? 'host' : principal.isGuest ? 'guest' : 'participant',
        status: 'joined',
        agoraUid,
        joinedAt: now,
      });
    }

    await meeting.save();

    const messages = await ChatMessage.find({ meetingId: normalizedId }).sort({ createdAt: 1 }).limit(200);
    const agora = generateAgoraRtcCredentials({
      channelName: meeting.agoraChannelName || meeting.meetingId,
      uid: agoraUid,
      role: 'publisher',
    });

    return res.json({
      message: 'Joined meeting successfully.',
      pendingApproval: false,
      meeting: sanitizeMeeting(meeting, isHost ? principal.id : null, { includeHostDetails: isHost }),
      agora,
      participant: {
        id: participantDoc._id.toString(),
        name: participantDoc.name,
        role: participantDoc.role,
        isGuest: participantDoc.isGuest,
        agoraUid,
      },
      messages: messages.map(sanitizeMessage),
      guestToken,
      guest: guestProfile,
    });
  } catch (err) {
    return next(err);
  }
};

exports.getAgoraToken = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }
    if (meeting.status === 'ended') {
      return res.status(410).json({ message: 'Meeting has ended.' });
    }

    const isHost = !req.principal.isGuest && meeting.host.toString() === req.principal.id;
    if (!isHost) {
      const participantQuery = req.principal.isGuest
        ? { meetingId: normalizedId, guestId: req.principal.guestId }
        : { meetingId: normalizedId, user: req.principal._id };
      const participantDoc = await MeetingParticipant.findOne(participantQuery);
      if (!participantDoc || !['approved', 'joined'].includes(participantDoc.status)) {
        return res.status(403).json({ message: 'You are not authorized to access Agora credentials for this meeting.' });
      }
    }

    const uid = Number(req.query.uid) || makeNumericUid(req.principal.id);
    const agora = generateAgoraRtcCredentials({
      channelName: meeting.agoraChannelName || meeting.meetingId,
      uid,
      role: 'publisher',
    });

    return res.json({ agora });
  } catch (err) {
    return next(err);
  }
};

exports.getParticipants = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const docs = await MeetingParticipant.find({ meetingId: normalizedId }).sort({ createdAt: 1 });
    return res.json({
      participants: docs.map((p) => ({
        id: p._id.toString(),
        userId: p.user ? p.user.toString() : p.guestId,
        name: p.name,
        email: p.email,
        role: p.role,
        isGuest: p.isGuest,
        status: p.status,
        agoraUid: p.agoraUid,
        joinedAt: p.joinedAt,
        leftAt: p.leftAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
};

exports.approveParticipant = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can approve participants.' });
    }

    const participantDoc = await MeetingParticipant.findById(req.params.participantId);
    if (!participantDoc || participantDoc.meetingId !== normalizedId) {
      return res.status(404).json({ message: 'Join request not found.' });
    }

    participantDoc.status = 'approved';
    await participantDoc.save();

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('join-request-resolved', {
        participantId: participantDoc._id.toString(),
        principalId: participantDoc.user ? participantDoc.user.toString() : participantDoc.guestId,
        decision: 'approved',
      });
    }

    return res.json({ message: `${participantDoc.name} approved.`, status: 'approved' });
  } catch (err) {
    return next(err);
  }
};

exports.rejectParticipant = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can reject participants.' });
    }

    const participantDoc = await MeetingParticipant.findById(req.params.participantId);
    if (!participantDoc || participantDoc.meetingId !== normalizedId) {
      return res.status(404).json({ message: 'Join request not found.' });
    }

    participantDoc.status = 'rejected';
    await participantDoc.save();

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('join-request-resolved', {
        participantId: participantDoc._id.toString(),
        principalId: participantDoc.user ? participantDoc.user.toString() : participantDoc.guestId,
        decision: 'rejected',
      });
    }

    return res.json({ message: `${participantDoc.name} declined.`, status: 'rejected' });
  } catch (err) {
    return next(err);
  }
};

exports.removeParticipant = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can remove participants.' });
    }

    const participantDoc = await MeetingParticipant.findById(req.params.participantId);
    if (!participantDoc || participantDoc.meetingId !== normalizedId) {
      return res.status(404).json({ message: 'Participant not found in this meeting.' });
    }
    if (participantDoc.role === 'host') {
      return res.status(400).json({ message: 'Host cannot be removed from the meeting.' });
    }

    const now = new Date();
    participantDoc.status = 'removed';
    participantDoc.leftAt = now;
    await participantDoc.save();

    const embedded = meeting.participants.find((p) =>
      participantDoc.isGuest
        ? p.guestId === participantDoc.guestId
        : p.user && participantDoc.user && p.user.toString() === participantDoc.user.toString()
    );
    if (embedded) {
      embedded.status = 'removed';
      embedded.leftAt = now;
      await meeting.save();
    }

    const principalId = participantDoc.user ? participantDoc.user.toString() : participantDoc.guestId;
    const io = req.app.get('io');
    if (io && io.removePrincipalFromRoom) {
      await io.removePrincipalFromRoom({
        meetingId: normalizedId,
        principalId,
        removedBy: req.user.name,
      });
    }

    return res.json({ message: `${participantDoc.name} removed from the meeting.`, status: 'removed' });
  } catch (err) {
    return next(err);
  }
};

exports.leaveMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }

    const principal = req.principal;
    const now = new Date();
    const participant = meeting.participants.find((p) =>
      principal.isGuest ? p.guestId === principal.guestId : p.user && p.user.toString() === principal.id
    );
    if (participant) {
      participant.leftAt = now;
      participant.status = 'left';
      await meeting.save();
    }

    const query = principal.isGuest
      ? { meetingId: normalizedId, guestId: principal.guestId }
      : { meetingId: normalizedId, user: principal._id };
    const doc = await MeetingParticipant.findOne(query);
    if (doc) {
      doc.leftAt = now;
      doc.status = 'left';
      await doc.save();
    }

    return res.json({ message: 'Left meeting successfully.' });
  } catch (err) {
    return next(err);
  }
};

exports.endMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }

    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the meeting host can end the meeting for everyone.' });
    }

    const now = new Date();
    if (meeting.status !== 'ended') {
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
    }

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('meeting-ended', {
        meetingId: normalizedId,
        endedBy: req.user.name,
        endedAt: meeting.endedAt,
      });
    }

    return res.json({
      message: 'Meeting ended for all participants.',
      meeting: sanitizeMeeting(meeting, req.user._id),
    });
  } catch (err) {
    return next(err);
  }
};

exports.toggleLock = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }

    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can lock or unlock the meeting.' });
    }

    meeting.isLocked = !meeting.isLocked;
    await meeting.save();

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('meeting-lock-changed', {
        meetingId: normalizedId,
        isLocked: meeting.isLocked,
      });
    }

    return res.json({
      message: meeting.isLocked ? 'Meeting locked.' : 'Meeting unlocked.',
      isLocked: meeting.isLocked,
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateAccessSettings = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }
    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can manage meeting access.' });
    }

    const { isLocked, requiresApproval, allowGuestJoin } = req.body;
    if (typeof isLocked === 'boolean') meeting.isLocked = isLocked;
    if (typeof requiresApproval === 'boolean') meeting.requiresApproval = requiresApproval;
    if (typeof allowGuestJoin === 'boolean') meeting.allowGuestJoin = allowGuestJoin;
    await meeting.save();

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('meeting-settings-changed', {
        meetingId: normalizedId,
        isLocked: meeting.isLocked,
        requiresApproval: meeting.requiresApproval,
        allowGuestJoin: meeting.allowGuestJoin,
      });
    }

    return res.json({
      message: 'Meeting access settings updated.',
      isLocked: meeting.isLocked,
      requiresApproval: meeting.requiresApproval,
      allowGuestJoin: meeting.allowGuestJoin,
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMeetingHistory = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { search = '', role = 'all', status = 'all' } = req.query;

    const filter = {};
    if (role === 'hosted') {
      filter.host = userId;
    } else if (role === 'joined') {
      filter['participants.user'] = userId;
      filter.host = { $ne: userId };
    } else {
      filter.$or = [{ host: userId }, { 'participants.user': userId }];
    }

    if (status && status !== 'all' && ['scheduled', 'active', 'ended'].includes(status)) {
      filter.status = status;
    }

    if (search && search.trim()) {
      const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [
        {
          $or: [{ title: regex }, { meetingId: regex }, { hostName: regex }],
        },
      ];
    }

    const meetings = await Meeting.find(filter).sort({ startedAt: -1, createdAt: -1 }).limit(100);

    return res.json({
      meetings: meetings.map((m) => sanitizeMeeting(m, userId, { includeHostDetails: true })),
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMeetingMessages = async (req, res, next) => {
  try {
    const auth = await assertAuthorizedMeetingAccess(req.params.meetingId, req.principal);
    if (!auth.ok) {
      return res.status(auth.status).json({ message: auth.message });
    }
    const messages = await ChatMessage.find({ meetingId: auth.normalizedId }).sort({ createdAt: 1 }).limit(200);
    return res.json({
      messages: messages.map(sanitizeMessage),
    });
  } catch (err) {
    return next(err);
  }
};

exports.uploadChatFile = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(404).json({ message: 'Meeting not found.' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'Please attach a file to share.' });
    }

    const fileUrl = `/uploads/${path.basename(req.file.path)}`;
    const caption = typeof req.body?.text === 'string' ? req.body.text.trim() : '';

    const message = await Message.create({
      meetingId: normalizedId,
      sender: req.principal.isGuest ? null : req.principal._id,
      senderGuestId: req.principal.isGuest ? req.principal.guestId : null,
      senderName: req.principal.name,
      senderAvatarColor: req.principal.avatarColor || '#4f46e5',
      text: caption || `Shared a file: ${req.file.originalname}`,
      type: 'file',
      fileUrl,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      fileType: req.file.mimetype,
    });

    await Meeting.updateOne({ meetingId: normalizedId }, { $inc: { messageCount: 1 } });

    const payload = sanitizeMessage(message);
    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('new-chat-message', payload);
    }

    return res.status(201).json({
      message: payload,
    });
  } catch (err) {
    return next(err);
  }
};
