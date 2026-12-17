const { RtcTokenBuilder, RtcRole } = require('agora-token');

/**
 * Generates an Agora RTC token for a given channel and numeric UID.
 * Supports:
 * 1. Secured mode: AGORA_APP_ID + AGORA_APP_CERTIFICATE -> returns signed RTC token
 * 2. Testing mode: AGORA_APP_ID only -> returns token: null (App ID only mode)
 * 3. Unconfigured: returns configured: false so client runs in preview/socket fallback mode gracefully
 */
function generateAgoraRtcCredentials({ channelName, uid, role = 'publisher', expireSeconds = 3600 * 4 }) {
  const appId = (process.env.AGORA_APP_ID || '').trim();
  const appCertificate = (process.env.AGORA_APP_CERTIFICATE || '').trim();
  const numericUid = Number(uid) || Math.floor(100000 + Math.random() * 899999);

  if (!appId) {
    return {
      configured: false,
      mode: 'unconfigured',
      appId: '',
      channelName,
      uid: numericUid,
      token: null,
      expiresAt: null,
    };
  }

  if (!appCertificate) {
    return {
      configured: true,
      mode: 'app-id-only',
      appId,
      channelName,
      uid: numericUid,
      token: null,
      expiresAt: null,
    };
  }

  const currentTimestamp = Math.floor(Date.now() / 1000);
  const privilegeExpiredTs = currentTimestamp + expireSeconds;
  const agoraRole = role === 'subscriber' ? RtcRole.SUBSCRIBER : RtcRole.PUBLISHER;

  const token = RtcTokenBuilder.buildTokenWithUid(
    appId,
    appCertificate,
    channelName,
    numericUid,
    agoraRole,
    privilegeExpiredTs,
    privilegeExpiredTs
  );

  return {
    configured: true,
    mode: 'token',
    appId,
    channelName,
    uid: numericUid,
    token,
    expiresAt: new Date(privilegeExpiredTs * 1000).toISOString(),
  };
}

module.exports = { generateAgoraRtcCredentials };
