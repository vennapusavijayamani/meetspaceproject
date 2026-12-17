const mongoose = require('mongoose');

const meetingParticipantSchema = new mongoose.Schema(
  {
    meeting: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Meeting',
      required: true,
      index: true,
    },
    meetingId: {
      type: String,
      required: true,
      index: true,
      lowercase: true,
      trim: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    guestId: {
      type: String,
      default: null,
      index: true,
    },
    isGuest: {
      type: Boolean,
      default: false,
    },
    name: {
      type: String,
      required: [true, 'Participant name is required'],
      trim: true,
      maxlength: [60, 'Participant name cannot exceed 60 characters'],
    },
    email: {
      type: String,
      default: '',
      lowercase: true,
      trim: true,
    },
    avatarColor: {
      type: String,
      default: '#4f46e5',
    },
    role: {
      type: String,
      enum: ['host', 'participant', 'guest'],
      default: 'participant',
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'joined', 'left', 'removed'],
      default: 'joined',
      index: true,
    },
    agoraUid: {
      type: Number,
      default: null,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    leftAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MeetingParticipant', meetingParticipantSchema);
