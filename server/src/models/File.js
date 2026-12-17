const mongoose = require('mongoose');

const fileSchema = new mongoose.Schema(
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
    uploadedByUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    uploadedByGuestId: {
      type: String,
      default: null,
    },
    uploadedByName: {
      type: String,
      required: [true, 'Uploader name is required'],
      trim: true,
    },
    originalName: {
      type: String,
      required: [true, 'Original filename is required'],
      trim: true,
    },
    storedName: {
      type: String,
      required: [true, 'Stored filename is required'],
      trim: true,
    },
    mimeType: {
      type: String,
      required: [true, 'MIME type is required'],
      trim: true,
    },
    size: {
      type: Number,
      required: true,
      min: [0, 'File size must be non-negative'],
    },
    path: {
      type: String,
      required: [true, 'File storage path is required'],
    },
  },
  { timestamps: true }
);

fileSchema.index({ meetingId: 1, createdAt: -1 });

module.exports = mongoose.model('File', fileSchema);
