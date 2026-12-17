const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const request = require('supertest');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { io: Client } = require('socket.io-client');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key';

const app = require('../src/app');
const { registerSocketHandlers } = require('../src/socket/socketHandler');
const User = require('../src/models/User');
const Meeting = require('../src/models/Meeting');
const MeetingParticipant = require('../src/models/MeetingParticipant');
const MeetingInvitation = require('../src/models/MeetingInvitation');
const Message = require('../src/models/Message');
const File = require('../src/models/File');
const { installInMemoryMongooseShim } = require('./inMemoryMongooseShim');

let server;
let baseUrl;
let ioServer;
let usingRealMongo = false;

test.before(async () => {
  const testUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/meetspace_test';
  try {
    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 1200 });
    usingRealMongo = true;
    console.log(`[Test] Using real MongoDB at ${testUri}`);
  } catch {
    usingRealMongo = false;
    installInMemoryMongooseShim({
      User,
      Meeting,
      Message,
      MeetingParticipant,
      MeetingInvitation,
      File,
    });
    console.log('[Test] Local MongoDB not running; using in-memory Mongoose shim for API & Socket.IO tests');
  }

  server = http.createServer(app);
  ioServer = new Server(server, {
    cors: { origin: '*', credentials: true },
  });
  app.set('io', ioServer);
  registerSocketHandlers(ioServer);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (ioServer) await new Promise((resolve) => ioServer.close(resolve));
  if (server) await new Promise((resolve) => server.close(resolve));
  if (usingRealMongo && mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test.beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Meeting.deleteMany({}),
    MeetingParticipant.deleteMany({}),
    MeetingInvitation.deleteMany({}),
    Message.deleteMany({}),
    File.deleteMany({}),
  ]);
});

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const socket = Client(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      forceNew: true,
    });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}

test('Health check responds with ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('Authentication lifecycle: register, validation, login, profile update, password change, logout', async () => {
  const badReg = await request(app).post('/api/auth/register').send({
    name: 'A',
    email: 'invalid-email',
    password: '123',
  });
  assert.equal(badReg.status, 400);

  const regRes = await request(app).post('/api/auth/register').send({
    name: 'Aarav Sharma',
    email: 'aarav@meetspace.test',
    password: 'password123',
    confirmPassword: 'password123',
    roleTitle: 'Host Lead',
  });
  assert.equal(regRes.status, 201);
  assert.ok(regRes.body.token);
  assert.equal(regRes.body.user.email, 'aarav@meetspace.test');

  const dupRes = await request(app).post('/api/auth/register').send({
    name: 'Aarav Duplicate',
    email: 'aarav@meetspace.test',
    password: 'password123',
  });
  assert.equal(dupRes.status, 409);

  const loginRes = await request(app).post('/api/auth/login').send({
    email: 'aarav@meetspace.test',
    password: 'password123',
  });
  assert.equal(loginRes.status, 200);
  const token = loginRes.body.token;

  const meRes = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.user.name, 'Aarav Sharma');

  const updateRes = await request(app)
    .put('/api/users/profile')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Aarav S.', bio: 'Full Stack Developer' });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.body.user.name, 'Aarav S.');
  assert.equal(updateRes.body.user.bio, 'Full Stack Developer');

  const pwRes = await request(app)
    .put('/api/users/password')
    .set('Authorization', `Bearer ${token}`)
    .send({
      currentPassword: 'password123',
      newPassword: 'newpassword456',
      confirmNewPassword: 'newpassword456',
    });
  assert.equal(pwRes.status, 200);

  const reLogin = await request(app).post('/api/auth/login').send({
    email: 'aarav@meetspace.test',
    password: 'newpassword456',
  });
  assert.equal(reLogin.status, 200);

  const logoutRes = await request(app).post('/api/auth/logout');
  assert.equal(logoutRes.status, 200);
});

test('Meetings REST + Agora credentials, guest join, waiting room approval, file share, chat, host controls', async () => {
  const hostReg = await request(app).post('/api/auth/register').send({
    name: 'Host User',
    email: 'host@meetspace.test',
    password: 'password123',
  });
  const hostToken = hostReg.body.token;

  // Create meeting with passcode and host approval enabled
  const createRes = await request(app)
    .post('/api/meetings')
    .set('Authorization', `Bearer ${hostToken}`)
    .send({
      title: 'Capstone Viva Review',
      description: 'Final project demo',
      passcode: '4321',
      requiresApproval: true,
      allowGuestJoin: true,
      inviteEmails: ['reviewer@example.com'],
    });

  assert.equal(createRes.status, 201);
  const { meetingId } = createRes.body.meeting;
  assert.match(meetingId, /^[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}$/);
  assert.equal(createRes.body.invitations.length, 1);
  assert.equal(createRes.body.invitations[0].status, 'sent');

  // Host joins room via Socket.IO
  const hostJoinRes = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${hostToken}`)
    .send({});
  assert.equal(hostJoinRes.status, 200);
  assert.ok(hostJoinRes.body.agora);

  const hostSocket = await connectSocket(hostToken);
  const hostJoinAck = await new Promise((resolve) => {
    hostSocket.emit('join-room', { meetingId, audioEnabled: true, videoEnabled: true }, resolve);
  });
  assert.equal(hostJoinAck.ok, true);
  assert.equal(hostJoinAck.isHost, true);

  // Guest fails without passcode
  const badGuestJoin = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .send({ guestName: 'External Guest', passcode: 'wrong' });
  assert.equal(badGuestJoin.status, 403);
  assert.equal(badGuestJoin.body.passcodeRequired, true);

  // Guest submits join request -> enters waiting room (202 pendingApproval)
  const requestReceived = new Promise((resolve) => {
    hostSocket.once('join-request-received', resolve);
  });

  const pendingGuestJoin = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .send({ guestName: 'External Guest', guestEmail: 'guest@ext.com', passcode: '4321' });
  assert.equal(pendingGuestJoin.status, 202);
  assert.equal(pendingGuestJoin.body.pendingApproval, true);
  assert.ok(pendingGuestJoin.body.guestToken);
  const guestToken = pendingGuestJoin.body.guestToken;
  const participantId = pendingGuestJoin.body.participantId;

  const reqEvent = await requestReceived;
  assert.equal(reqEvent.name, 'External Guest');

  // Host approves guest
  const approveRes = await request(app)
    .post(`/api/meetings/${meetingId}/participants/${participantId}/approve`)
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.body.status, 'approved');

  // Guest completes join and gets Agora credentials
  const approvedGuestJoin = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${guestToken}`)
    .send({ passcode: '4321' });
  assert.equal(approvedGuestJoin.status, 200);
  assert.equal(approvedGuestJoin.body.pendingApproval, false);
  assert.ok(approvedGuestJoin.body.agora);

  // Agora token refresh endpoint
  const agoraRes = await request(app)
    .get(`/api/meetings/${meetingId}/agora-token`)
    .set('Authorization', `Bearer ${guestToken}`);
  assert.equal(agoraRes.status, 200);
  assert.equal(agoraRes.body.agora.channelName, meetingId);

  const guestSocket = await connectSocket(guestToken);
  const userJoinedPromise = new Promise((resolve) => {
    hostSocket.once('user-joined', resolve);
  });
  const guestJoinAck = await new Promise((resolve) => {
    guestSocket.emit('join-room', { meetingId, audioEnabled: true, videoEnabled: false }, resolve);
  });
  assert.equal(guestJoinAck.ok, true);
  assert.equal(guestJoinAck.participants.length, 1);

  const joinedEvent = await userJoinedPromise;
  assert.equal(joinedEvent.participant.name, 'External Guest');

  // Test real-time chat persisted
  const chatReceived = new Promise((resolve) => {
    guestSocket.once('new-chat-message', resolve);
  });
  const chatAck = await new Promise((resolve) => {
    hostSocket.emit('send-chat-message', { meetingId, text: 'Hello everyone!' }, resolve);
  });
  assert.equal(chatAck.ok, true);
  const chatMsg = await chatReceived;
  assert.equal(chatMsg.text, 'Hello everyone!');

  // Test file sharing in chat + File model + protected download + filetype validation
  const outsiderReg = await request(app).post('/api/auth/register').send({
    name: 'Outsider User',
    email: 'outsider@meetspace.test',
    password: 'password123',
  });
  const outsiderToken = outsiderReg.body.token;

  const badTmpFile = path.join(__dirname, 'malware.exe');
  fs.writeFileSync(badTmpFile, 'MZ-fake');
  const badUploadRes = await request(app)
    .post(`/api/meetings/${meetingId}/files`)
    .set('Authorization', `Bearer ${hostToken}`)
    .attach('file', badTmpFile);
  fs.unlinkSync(badTmpFile);
  assert.equal(badUploadRes.status, 400);

  const tmpFile = path.join(__dirname, 'sample-note.txt');
  fs.writeFileSync(tmpFile, 'MeetSpace shared note content');
  const fileMsgPromise = new Promise((resolve) => {
    guestSocket.once('new-chat-message', resolve);
  });
  const uploadRes = await request(app)
    .post(`/api/meetings/${meetingId}/files`)
    .set('Authorization', `Bearer ${hostToken}`)
    .attach('file', tmpFile);
  fs.unlinkSync(tmpFile);
  assert.equal(uploadRes.status, 201);
  assert.equal(uploadRes.body.message.type, 'file');
  assert.equal(uploadRes.body.message.fileName, 'sample-note.txt');
  assert.ok(uploadRes.body.file?.id);
  const uploadedMsg = await fileMsgPromise;
  assert.equal(uploadedMsg.fileName, 'sample-note.txt');

  // Authorized guest can list and download the protected file
  const fileListRes = await request(app)
    .get(`/api/meetings/${meetingId}/files`)
    .set('Authorization', `Bearer ${guestToken}`);
  assert.equal(fileListRes.status, 200);
  assert.equal(fileListRes.body.files.length, 1);

  const downloadRes = await request(app)
    .get(uploadRes.body.message.fileUrl)
    .set('Authorization', `Bearer ${guestToken}`);
  assert.equal(downloadRes.status, 200);
  assert.equal(downloadRes.text, 'MeetSpace shared note content');

  // Unauthorized outsider cannot list or download the file
  const outsiderDownloadRes = await request(app)
    .get(uploadRes.body.message.fileUrl)
    .set('Authorization', `Bearer ${outsiderToken}`);
  assert.equal(outsiderDownloadRes.status, 403);

  // Cleanup uploaded file
  const savedFileDoc = await File.findById(uploadRes.body.file.id);
  const uploadedDiskPath = path.join(__dirname, '..', 'uploads', savedFileDoc.storedName);
  if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);

  const msgsRes = await request(app)
    .get(`/api/meetings/${meetingId}/messages`)
    .set('Authorization', `Bearer ${guestToken}`);
  assert.equal(msgsRes.status, 200);
  assert.equal(msgsRes.body.messages.length, 2);

  // Host mute participant
  const forceMuted = new Promise((resolve) => {
    guestSocket.once('force-mute', resolve);
  });
  hostSocket.emit('host-mute-participant', {
    meetingId,
    targetSocketId: guestSocket.id,
  });
  await forceMuted;

  // Host end meeting for everyone
  const endedPromise = new Promise((resolve) => {
    guestSocket.once('meeting-ended', resolve);
  });
  const endAck = await new Promise((resolve) => {
    hostSocket.emit('host-end-meeting', { meetingId }, resolve);
  });
  assert.equal(endAck.ok, true);
  await endedPromise;

  // Verify meeting history
  const historyHost = await request(app)
    .get('/api/meetings/history?role=hosted&status=ended')
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(historyHost.status, 200);
  assert.equal(historyHost.body.meetings.length, 1);
  assert.equal(historyHost.body.meetings[0].status, 'ended');
  assert.equal(historyHost.body.meetings[0].messageCount, 2);

  hostSocket.disconnect();
  guestSocket.disconnect();
});

test('Schedule meeting, update schedule, send additional invite, and delete meeting', async () => {
  const hostReg = await request(app).post('/api/auth/register').send({
    name: 'Planner Host',
    email: 'planner@meetspace.test',
    password: 'password123',
  });
  const token = hostReg.body.token;

  const futureDate = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const schedRes = await request(app)
    .post('/api/meetings')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'Sprint Planning',
      description: 'Q4 roadmap',
      meetingType: 'scheduled',
      scheduledAt: futureDate,
      durationMinutes: 45,
      startImmediately: false,
      inviteEmails: ['alice@example.com', 'bob@example.com'],
    });
  assert.equal(schedRes.status, 201);
  assert.equal(schedRes.body.meeting.status, 'scheduled');
  assert.equal(schedRes.body.meeting.meetingType, 'scheduled');
  assert.equal(schedRes.body.invitations.length, 2);

  const meetingId = schedRes.body.meeting.meetingId;

  const updateRes = await request(app)
    .put(`/api/meetings/${meetingId}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ title: 'Sprint Planning v2', durationMinutes: 90 });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.body.meeting.title, 'Sprint Planning v2');
  assert.equal(updateRes.body.meeting.durationMinutes, 90);

  const inviteMore = await request(app)
    .post(`/api/meetings/${meetingId}/invitations`)
    .set('Authorization', `Bearer ${token}`)
    .send({ emails: ['carol@example.com'] });
  assert.equal(inviteMore.status, 201);
  assert.equal(inviteMore.body.invitations.length, 1);

  const delRes = await request(app)
    .delete(`/api/meetings/${meetingId}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delRes.status, 200);

  const getAfterDel = await request(app)
    .get(`/api/meetings/${meetingId}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(getAfterDel.status, 404);
});

test('Guest always requires host approval and can be rejected by host', async () => {
  const hostReg = await request(app).post('/api/auth/register').send({
    name: 'Strict Host',
    email: 'stricthost@meetspace.test',
    password: 'password123',
  });
  const hostToken = hostReg.body.token;

  const createRes = await request(app)
    .post('/api/meetings')
    .set('Authorization', `Bearer ${hostToken}`)
    .send({
      title: 'Open Instant Sync',
      requiresApproval: false,
      allowGuestJoin: true,
    });
  assert.equal(createRes.status, 201);
  const { meetingId } = createRes.body.meeting;

  const guestReq = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .send({ guestName: 'Uninvited Guest' });
  assert.equal(guestReq.status, 202);
  assert.equal(guestReq.body.pendingApproval, true);

  const rejectRes = await request(app)
    .post(`/api/meetings/${meetingId}/participants/${guestReq.body.participantId}/reject`)
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.body.status, 'rejected');

  const retryJoin = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${guestReq.body.guestToken}`)
    .send({});
  assert.equal(retryJoin.status, 403);
});

test('Host removes participant and persists removal to prevent rejoining and file access', async () => {
  const [hostReg, memberReg] = await Promise.all([
    request(app).post('/api/auth/register').send({
      name: 'Room Host',
      email: 'roomhost@meetspace.test',
      password: 'password123',
    }),
    request(app).post('/api/auth/register').send({
      name: 'Room Member',
      email: 'roommember@meetspace.test',
      password: 'password123',
    }),
  ]);
  const hostToken = hostReg.body.token;
  const memberToken = memberReg.body.token;

  const createRes = await request(app)
    .post('/api/meetings')
    .set('Authorization', `Bearer ${hostToken}`)
    .send({ title: 'Moderated Session' });
  assert.equal(createRes.status, 201);
  const { meetingId } = createRes.body.meeting;

  await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${hostToken}`)
    .send({});
  await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${memberToken}`)
    .send({});

  const tmpFile = path.join(__dirname, 'mod-note.txt');
  fs.writeFileSync(tmpFile, 'Confidential meeting file');
  const uploadRes = await request(app)
    .post(`/api/meetings/${meetingId}/files`)
    .set('Authorization', `Bearer ${hostToken}`)
    .attach('file', tmpFile);
  fs.unlinkSync(tmpFile);
  assert.equal(uploadRes.status, 201);

  const hostSocket = await connectSocket(hostToken);
  const memberSocket = await connectSocket(memberToken);

  await new Promise((resolve) => hostSocket.emit('join-room', { meetingId }, resolve));
  await new Promise((resolve) => memberSocket.emit('join-room', { meetingId }, resolve));

  const removedNotice = new Promise((resolve) => {
    memberSocket.once('removed-from-meeting', resolve);
  });
  const removeAck = await new Promise((resolve) => {
    hostSocket.emit('host-remove-participant', { meetingId, targetSocketId: memberSocket.id }, resolve);
  });
  assert.equal(removeAck.ok, true);
  await removedNotice;

  // Rejoin attempts via REST, Agora token, file download, and Socket.IO must all be blocked (403 / false)
  const rejoinRes = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${memberToken}`)
    .send({});
  assert.equal(rejoinRes.status, 403);
  assert.equal(rejoinRes.body.removedFromMeeting, true);

  const tokenRes = await request(app)
    .get(`/api/meetings/${meetingId}/agora-token`)
    .set('Authorization', `Bearer ${memberToken}`);
  assert.equal(tokenRes.status, 403);

  const fileAttemptRes = await request(app)
    .get(uploadRes.body.message.fileUrl)
    .set('Authorization', `Bearer ${memberToken}`);
  assert.equal(fileAttemptRes.status, 403);

  const socketRetryAck = await new Promise((resolve) => {
    memberSocket.emit('join-room', { meetingId }, resolve);
  });
  assert.equal(socketRetryAck.ok, false);

  const savedFileDoc = await File.findById(uploadRes.body.file.id);
  const uploadedDiskPath = path.join(__dirname, '..', 'uploads', savedFileDoc.storedName);
  if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);

  hostSocket.disconnect();
  memberSocket.disconnect();
});
