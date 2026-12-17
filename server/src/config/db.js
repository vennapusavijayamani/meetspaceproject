const mongoose = require('mongoose');

/**
 * Connect to MongoDB using MONGODB_URI.
 */
async function connectDB(uriOverride) {
  const targetUri = uriOverride || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/meetspace';

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  try {
    await mongoose.connect(targetUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[DB] Connected to MongoDB: ${targetUri}`);
    return mongoose.connection;
  } catch (err) {
    console.error(`[DB] Failed to connect to MongoDB at "${targetUri}": ${err.message}`);
    console.error('[DB] Ensure MongoDB is running locally or configure MONGODB_URI (e.g. MongoDB Atlas) in server/.env');
    throw err;
  }
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB };
