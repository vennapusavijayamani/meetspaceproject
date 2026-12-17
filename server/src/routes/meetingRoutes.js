const express = require('express');
const meetingController = require('../controllers/meetingController');
const fileController = require('../controllers/fileController');
const { protect, protectOrGuest, optionalAuth } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

router.get('/history', protect, meetingController.getMeetingHistory);
router.post('/', protect, meetingController.createMeeting);

router.get('/:meetingId', optionalAuth, meetingController.getMeetingById);
router.put('/:meetingId', protect, meetingController.updateMeeting);
router.delete('/:meetingId', protect, meetingController.deleteMeeting);
router.post('/:meetingId/invitations', protect, meetingController.sendInvitations);

router.post('/:meetingId/join', optionalAuth, meetingController.joinMeeting);
router.get('/:meetingId/agora-token', protectOrGuest, meetingController.getAgoraToken);
router.get('/:meetingId/participants', protectOrGuest, meetingController.getParticipants);
router.post('/:meetingId/participants/:participantId/approve', protect, meetingController.approveParticipant);
router.post('/:meetingId/participants/:participantId/reject', protect, meetingController.rejectParticipant);
router.post('/:meetingId/participants/:participantId/remove', protect, meetingController.removeParticipant);

router.post('/:meetingId/leave', protectOrGuest, meetingController.leaveMeeting);
router.post('/:meetingId/end', protect, meetingController.endMeeting);
router.patch('/:meetingId/lock', protect, meetingController.toggleLock);
router.patch('/:meetingId/settings', protect, meetingController.updateAccessSettings);

router.get('/:meetingId/messages', protectOrGuest, meetingController.getMeetingMessages);

router.get('/:meetingId/files', protectOrGuest, fileController.listMeetingFiles);
router.post(
  '/:meetingId/files',
  protectOrGuest,
  fileController.ensureMeetingMember,
  upload.single('file'),
  fileController.uploadMeetingFile
);
router.get('/:meetingId/files/:fileId/download', protectOrGuest, fileController.downloadMeetingFile);

module.exports = router;
