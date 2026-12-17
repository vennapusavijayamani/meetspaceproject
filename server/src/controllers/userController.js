const User = require('../models/User');
const Meeting = require('../models/Meeting');

exports.getProfile = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const [hostedCount, participatedCount, meetings] = await Promise.all([
      Meeting.countDocuments({ host: userId }),
      Meeting.countDocuments({ 'participants.user': userId, host: { $ne: userId } }),
      Meeting.find({
        $or: [{ host: userId }, { 'participants.user': userId }],
      }).select('durationSeconds status'),
    ]);

    const totalDurationSeconds = meetings.reduce((sum, m) => sum + (m.durationSeconds || 0), 0);

    return res.json({
      user: req.user.toPublicJSON(),
      stats: {
        meetingsHosted: hostedCount,
        meetingsJoined: participatedCount,
        totalMeetings: hostedCount + participatedCount,
        totalMinutes: Math.round(totalDurationSeconds / 60),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { name, roleTitle, bio, avatarColor } = req.body;

    if (name !== undefined) {
      if (!name.trim() || name.trim().length < 2) {
        return res.status(400).json({ message: 'Name must be at least 2 characters.' });
      }
      req.user.name = name.trim();
    }
    if (roleTitle !== undefined) {
      req.user.roleTitle = roleTitle.trim().slice(0, 80);
    }
    if (bio !== undefined) {
      req.user.bio = bio.trim().slice(0, 300);
    }
    if (avatarColor !== undefined && /^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
      req.user.avatarColor = avatarColor;
    }

    await req.user.save();

    return res.json({
      message: 'Profile updated successfully.',
      user: req.user.toPublicJSON(),
    });
  } catch (err) {
    return next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmNewPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current and new passwords are required.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters.' });
    }
    if (confirmNewPassword !== undefined && newPassword !== confirmNewPassword) {
      return res.status(400).json({ message: 'New passwords do not match.' });
    }

    const userWithPassword = await User.findById(req.user._id).select('+password');
    const isMatch = await userWithPassword.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }

    userWithPassword.password = newPassword;
    await userWithPassword.save();

    return res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    return next(err);
  }
};
