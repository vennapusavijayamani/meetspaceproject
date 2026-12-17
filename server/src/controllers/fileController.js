const path = require('path');
const fs = require('fs');
const Meeting = require('../models/Meeting');
const MeetingParticipant = require('../models/MeetingParticipant');
const ChatMessage = require('../models/ChatMessage');
const File = require('../models/File');
const { normalizeMeetingId } = require('../utils/generateMeetingId');
const { uploadsDir } = require('../middleware/upload');

const ALLOWED_ACTIVE_STATUSES = new Set(['approved', 'joined', 'left']);

async function assertAuthorizedMeetingAccess(meetingId, principal) {
  const normalizedId = normalizeMeetingId(meetingId);
  if (!normalizedId) {
    return { ok: false, status: 400, message: 'Invalid meeting ID.' };
  }

  const meeting = await Meeting.findOne({ meetingId: normalizedId });
  if (!meeting) {
    return { ok: false, status: 404, message: 'Meeting not found.' };
  }

  const isHost = !principal.isGuest && meeting.host.toString() === principal.id;
  if (isHost) {
    return { ok: true, meeting, normalizedId, isHost: true };
  }

  const participantQuery = principal.isGuest
    ? { meetingId: normalizedId, guestId: principal.guestId }
    : { meetingId: normalizedId, user: principal._id };

  const participantDoc = await MeetingParticipant.findOne(participantQuery);
  if (!participantDoc) {
    return { ok: false, status: 403, message: 'You are not a participant of this meeting.' };
  }

  if (participantDoc.status === 'removed') {
    return { ok: false, status: 403, message: 'Removed participants cannot access meeting files.' };
  }
  if (participantDoc.status === 'rejected') {
    return { ok: false, status: 403, message: 'Declined participants cannot access meeting files.' };
  }
  if (!ALLOWED_ACTIVE_STATUSES.has(participantDoc.status)) {
    return { ok: false, status: 403, message: 'Waiting room participants cannot access meeting files yet.' };
  }

  return { ok: true, meeting, normalizedId, isHost: false, participantDoc };
}

exports.ensureMeetingMember = async (req, res, next) => {
  try {
    const auth = await assertAuthorizedMeetingAccess(req.params.meetingId, req.principal);
    if (!auth.ok) {
      return res.status(auth.status).json({ message: auth.message });
    }
    req.meetingContext = auth;
    return next();
  } catch (err) {
    return next(err);
  }
};

exports.uploadMeetingFile = async (req, res, next) => {
  try {
    const { meeting, normalizedId } =
      req.meetingContext || (await assertAuthorizedMeetingAccess(req.params.meetingId, req.principal));

    if (!meeting) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(404).json({ message: 'Meeting not found.' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Please attach a valid file to share.' });
    }

    const storedName = path.basename(req.file.path);
    const fileDoc = await File.create({
      meeting: meeting._id,
      meetingId: normalizedId,
      uploadedByUser: req.principal.isGuest ? null : req.principal._id,
      uploadedByGuestId: req.principal.isGuest ? req.principal.guestId : null,
      uploadedByName: req.principal.name,
      originalName: req.file.originalname,
      storedName,
      mimeType: req.file.mimetype || 'application/octet-stream',
      size: req.file.size,
      path: storedName,
    });

    const downloadUrl = `/api/meetings/${normalizedId}/files/${fileDoc._id.toString()}/download`;
    const caption = typeof req.body?.text === 'string' ? req.body.text.trim() : '';

    const message = await ChatMessage.create({
      meetingId: normalizedId,
      sender: req.principal.isGuest ? null : req.principal._id,
      senderGuestId: req.principal.isGuest ? req.principal.guestId : null,
      senderName: req.principal.name,
      senderAvatarColor: req.principal.avatarColor || '#4f46e5',
      text: caption || `Shared a file: ${req.file.originalname}`,
      type: 'file',
      file: fileDoc._id,
      fileId: fileDoc._id.toString(),
      fileUrl: downloadUrl,
      fileName: fileDoc.originalName,
      fileSize: fileDoc.size,
      fileType: fileDoc.mimeType,
    });

    await Meeting.updateOne({ meetingId: normalizedId }, { $inc: { messageCount: 1 } });

    const payload = {
      id: message._id.toString(),
      meetingId: message.meetingId,
      senderId: message.sender ? message.sender.toString() : message.senderGuestId || 'system',
      senderName: message.senderName,
      senderAvatarColor: message.senderAvatarColor,
      text: message.text,
      type: message.type,
      fileId: fileDoc._id.toString(),
      fileUrl: downloadUrl,
      fileName: fileDoc.originalName,
      fileSize: fileDoc.size,
      fileType: fileDoc.mimeType,
      createdAt: message.createdAt,
    };

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('new-chat-message', payload);
    }

    return res.status(201).json({
      message: payload,
      file: {
        id: fileDoc._id.toString(),
        meetingId: fileDoc.meetingId,
        originalName: fileDoc.originalName,
        mimeType: fileDoc.mimeType,
        size: fileDoc.size,
        uploadedByName: fileDoc.uploadedByName,
        downloadUrl,
        createdAt: fileDoc.createdAt,
      },
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    return next(err);
  }
};

exports.listMeetingFiles = async (req, res, next) => {
  try {
    const auth = await assertAuthorizedMeetingAccess(req.params.meetingId, req.principal);
    if (!auth.ok) {
      return res.status(auth.status).json({ message: auth.message });
    }

    const files = await File.find({ meetingId: auth.normalizedId }).sort({ createdAt: -1 });
    return res.json({
      files: files.map((f) => ({
        id: f._id.toString(),
        meetingId: f.meetingId,
        originalName: f.originalName,
        mimeType: f.mimeType,
        size: f.size,
        uploadedByName: f.uploadedByName,
        downloadUrl: `/api/meetings/${auth.normalizedId}/files/${f._id.toString()}/download`,
        createdAt: f.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
};

exports.downloadMeetingFile = async (req, res, next) => {
  try {
    const auth = await assertAuthorizedMeetingAccess(req.params.meetingId, req.principal);
    if (!auth.ok) {
      return res.status(auth.status).json({ message: auth.message });
    }

    const fileDoc = await File.findById(req.params.fileId);
    if (!fileDoc || fileDoc.meetingId !== auth.normalizedId) {
      return res.status(404).json({ message: 'File not found in this meeting.' });
    }

    const safeFileName = path.basename(fileDoc.storedName || fileDoc.path);
    const resolvedPath = path.resolve(uploadsDir, safeFileName);
    const normalizedRoot = path.resolve(uploadsDir) + path.sep;
    if (!resolvedPath.startsWith(normalizedRoot) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ message: 'Stored file is no longer available on disk.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.query.inline === '1' && (fileDoc.mimeType || '').startsWith('image/')) {
      res.type(fileDoc.mimeType);
      return res.sendFile(resolvedPath);
    }

    return res.download(resolvedPath, fileDoc.originalName);
  } catch (err) {
    return next(err);
  }
};

exports.assertAuthorizedMeetingAccess = assertAuthorizedMeetingAccess;
