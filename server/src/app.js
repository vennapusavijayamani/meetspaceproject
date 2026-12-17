const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const meetingRoutes = require('./routes/meetingRoutes');

const app = express();

const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:5173';
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'MeetSpace API',
    agoraConfigured: Boolean((process.env.AGORA_APP_ID || '').trim()),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/meetings', meetingRoutes);

app.use((req, res) => {
  res.status(404).json({ message: 'API endpoint not found.' });
});

// Centralized error handler
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ message: messages[0] || 'Validation failed.' });
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: 'Duplicate record already exists.' });
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ message: 'File size exceeds the 15 MB limit.' });
  }
  if (err.name === 'MulterError') {
    return res.status(400).json({ message: err.message || 'File upload failed.' });
  }

  console.error('[Server Error]', err);
  return res.status(err.status || 500).json({
    message: err.message || 'Internal server error.',
  });
});

module.exports = app;
