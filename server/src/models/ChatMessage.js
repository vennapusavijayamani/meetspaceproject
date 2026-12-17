const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema(
  {
    meetingId: {
      type: String,
      required: true,
      index: true,
      lowercase: true,
      trim: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    senderGuestId: {
      type: String,
      default: null,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
    },
    senderAvatarColor: {
      type: String,
      default: '#4f46e5',
    },
    text: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
    },
    type: {
      type: String,
      enum: ['chat', 'file', 'system'],
      default: 'chat',
    },
    file: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      default: null,
    },
    fileId: {
      type: String,
      default: '',
    },
    fileUrl: {
      type: String,
      default: '',
    },
    fileName: {
      type: String,
      default: '',
    },
    fileSize: {
      type: Number,
      default: 0,
    },
    fileType: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

chatMessageSchema.index({ meetingId: 1, createdAt: 1 });

module.exports = mongoose.model('ChatMessage', chatMessageSchema, 'messages');
