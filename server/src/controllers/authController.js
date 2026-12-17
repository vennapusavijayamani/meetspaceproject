const User = require('../models/User');
const { signToken, setAuthCookie, clearAuthCookie } = require('../middleware/auth');

exports.register = async (req, res, next) => {
  try {
    const { name, email, password, confirmPassword, roleTitle } = req.body;

    if (!name || !name.trim() || name.trim().length < 2) {
      return res.status(400).json({ message: 'Full name must be at least 2 characters.' });
    }
    if (!email || !/^\S+@\S+\.\S+$/.test(email.trim())) {
      return res.status(400).json({ message: 'Please provide a valid email address.' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      roleTitle: roleTitle ? roleTitle.trim() : 'MeetSpace Member',
      lastLoginAt: new Date(),
    });

    const token = signToken(user);
    setAuthCookie(res, token);

    return res.status(201).json({
      message: 'Account created successfully.',
      token,
      user: user.toPublicJSON(),
    });
  } catch (err) {
    return next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signToken(user);
    setAuthCookie(res, token);

    return res.json({
      message: 'Login successful.',
      token,
      user: user.toPublicJSON(),
    });
  } catch (err) {
    return next(err);
  }
};

exports.logout = async (req, res) => {
  clearAuthCookie(res);
  return res.json({ message: 'Logged out successfully.' });
};

exports.getMe = async (req, res) => {
  return res.json({ user: req.user.toPublicJSON() });
};
