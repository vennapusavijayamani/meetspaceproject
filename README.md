# MeetSpace – High-Quality Video Conferencing Solution

MeetSpace is a full-stack **MERN** real-time video conferencing web application built with **MongoDB**, **Express.js**, **React.js (Vite)**, **Node.js**, **Socket.IO**, and **Agora RTC SDK**.

---

## 1. Project Overview & Problem Statement

Remote collaboration often fragments across multiple disconnected tools for scheduling, sharing links, managing waiting rooms, real-time messaging, file sharing, and video calls. **MeetSpace** unifies these workflows into a centralized platform for students, educators, teams, and organizations.

### Core Objectives
1. Secure user registration, login, and profile management using **JWT** and **bcryptjs**.
2. Instant and scheduled meeting management with unique meeting IDs, shareable join links, and editable/deletable schedules.
3. Guest participation without registration, protected by mandatory **host waiting-room approval**.
4. Real-time multi-participant audio/video communication and screen sharing powered by **Agora RTC**.
5. Host participant moderation (approve, decline, mute, mute all, lock room, persistent participant removal, end meeting for everyone).
6. Real-time **Socket.IO** chat with persisted history, secure **Multer** + **MongoDB `File`** sharing with protected downloads, and browser **MediaRecorder** local recording.
7. Automated meeting email invitations using **Nodemailer**.

---

## 2. Technology Stack

- **Frontend:** React 18, Vite, React Router DOM, Axios, Lucide Icons, Responsive CSS
- **Backend:** Node.js, Express.js (RESTful APIs)
- **Database:** MongoDB, Mongoose
- **Real-Time Communication:** Socket.IO, Agora RTC SDK (`agora-rtc-sdk-ng` + `agora-token`)
- **Security & Auth:** JWT (`jsonwebtoken`), `bcryptjs`, protected routes, input validation, path-safe protected file downloads
- **Additional Tools:** Nodemailer, Multer, Browser `MediaRecorder` + Web Audio API

---

## 3. System Architecture

```mermaid
flowchart TB
    Client["React + Vite Client (Axios, Socket.IO Client, Agora RTC SDK, MediaRecorder)"]
    API["Express REST API + Auth & Multer Middleware"]
    Socket["Socket.IO Server (Rooms, Waiting Room, Chat, Moderation)"]
    DB[("MongoDB + Mongoose")]
    Agora["Agora SD-RTN Media Cloud"]
    SMTP["Nodemailer SMTP"]

    Client -->|"REST + Bearer JWT"| API
    Client <-->|"WebSockets"| Socket
    Client <-->|"Audio / Video / Screen Streams"| Agora
    API --> DB
    Socket --> DB
    API --> SMTP
```

---

## 4. Database Schema Design (`server/src/models/`)

1. **`User` (`User.js`):** `name`, `email` (unique index), `password` (`select: false`, bcrypt hashed), `roleTitle`, `bio`, `avatarColor`, `lastLoginAt`, `timestamps`.
2. **`Meeting` (`Meeting.js`):** `meetingId` (unique index), `title`, `description`, `host` (`ObjectId` ref `User`), `hostName`, `meetingType` (`instant` | `scheduled`), `scheduledAt`, `durationMinutes`, `passcode`, `isLocked`, `requiresApproval`, `allowGuestJoin`, `agoraChannelName`, `status` (`scheduled` | `active` | `ended`), `participants[]`, `startedAt`, `endedAt`, `durationSeconds`, `messageCount`, `timestamps`.
3. **`MeetingParticipant` (`MeetingParticipant.js`):** `meeting` (ref `Meeting`), `meetingId`, `user` (ref `User`, nullable), `guestId`, `isGuest`, `name`, `email`, `avatarColor`, `role` (`host` | `participant` | `guest`), `status` (`pending` | `approved` | `rejected` | `joined` | `left` | `removed`), `agoraUid`, `joinedAt`, `leftAt`, `timestamps`.
4. **`ChatMessage` (`ChatMessage.js` / `Message.js`):** `meetingId`, `sender` (ref `User`), `senderGuestId`, `senderName`, `senderAvatarColor`, `text`, `type` (`chat` | `file` | `system`), `file` (ref `File`), `fileId`, `fileUrl`, `fileName`, `fileSize`, `fileType`, `timestamps`.
5. **`File` (`File.js`):** `meeting` (ref `Meeting`), `meetingId`, `uploadedByUser` (ref `User`), `uploadedByGuestId`, `uploadedByName`, `originalName`, `storedName`, `mimeType`, `size`, `path`, `timestamps`.
6. **`MeetingInvitation` (`MeetingInvitation.js`):** `meeting` (ref `Meeting`), `meetingId`, `invitedBy` (ref `User`), `email`, `status` (`pending` | `sent` | `accepted` | `failed`), `sentAt`, `previewUrl`, `errorMessage`, `timestamps`.

---

## 5. REST API & Socket.IO Reference

### REST Endpoints
- **Auth (`/api/auth`):** `POST /register`, `POST /login`, `POST /logout`, `GET /me`
- **Profile (`/api/users`):** `GET /profile`, `PUT /profile`, `PUT /password`
- **Meetings (`/api/meetings`):**
  - `POST /` (create instant or scheduled meeting)
  - `GET /history` (filterable upcoming/active/ended history)
  - `GET /:meetingId`, `PUT /:meetingId`, `DELETE /:meetingId`
  - `POST /:meetingId/invitations` (send Nodemailer invites)
  - `POST /:meetingId/join` (authenticated or guest join + waiting room check)
  - `GET /:meetingId/agora-token` (dynamic Agora RTC token for authorized participants)
  - `GET /:meetingId/participants`, `POST /:meetingId/participants/:participantId/approve`, `POST /:meetingId/participants/:participantId/reject`, `POST /:meetingId/participants/:participantId/remove`
  - `POST /:meetingId/leave`, `POST /:meetingId/end`, `PATCH /:meetingId/lock`, `PATCH /:meetingId/settings`
- **Chat & Protected Files (`/api/meetings/:meetingId`):**
  - `GET /messages` (authorized meeting participants only)
  - `GET /files`, `POST /files` (`multer` allowlisted extensions/MIME up to 15 MB), `GET /files/:fileId/download` (authorized meeting participants only)

### Socket.IO Events
- **Client → Server:** `join-waiting-room`, `join-room`, `media-state-change`, `raise-hand`, `recording-status`, `send-chat-message`, `host-mute-participant`, `host-mute-all`, `host-remove-participant`, `host-end-meeting`, `leave-room`
- **Server → Client:** `user-joined`, `user-left`, `join-request-received`, `join-request-resolved`, `participant-media-updated`, `participant-hand-updated`, `new-chat-message`, `force-mute`, `meeting-lock-changed`, `meeting-settings-changed`, `recording-status-changed`, `removed-from-meeting`, `meeting-ended`

---

## 6. Environment Variables & Setup

### Prerequisites
- **Node.js** v18+ and **npm**
- **MongoDB** (Local Community Server at `mongodb://127.0.0.1:27017/meetspace` or MongoDB Atlas URI)
- **Agora Console Credentials** (`AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` for live multi-user cloud RTC)
- **SMTP Credentials** (optional; falls back to Nodemailer preview transport when blank)

### Installation
```bash
npm run install:all
```

### Server Configuration (`server/.env`)
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/meetspace
JWT_SECRET=replace_with_a_strong_random_secret
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173

AGORA_APP_ID=your_agora_app_id
AGORA_APP_CERTIFICATE=your_agora_app_certificate

SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_smtp_user
SMTP_PASS=your_smtp_password
SMTP_FROM="MeetSpace <noreply@meetspace.app>"
```

### Running the Application Locally
```bash
# Terminal 1 – Backend
cd server
npm run dev

# Terminal 2 – Frontend
cd client
npm run dev
```
- Backend runs on `http://localhost:5000`
- Frontend runs on `http://localhost:5173`

---

## 7. Verification & Phase-Wise Deliverables

### Automated Tests & Production Build
```bash
# Backend REST + Socket.IO integration tests
cd server
npm test

# Frontend Vite production bundle
cd client
npm run build
```

### Phase-Wise Summary
- **Phase 1 (Planning & Design):** Requirements analysis, role matrix, MERN + Agora + Socket.IO architecture, Mongoose schema design, and 12-view UI map.
- **Phase 2 (Development):** Complete Express/MongoDB backend, JWT + guest auth, Agora token generation, Socket.IO room & moderation events, Multer + `File` protected downloads, Nodemailer invites, and responsive React + Vite UI.
- **Phase 3 (Testing & Demonstration):** Verified auth, meeting CRUD, waiting-room approval/rejection, persistent participant removal & re-entry blocking, protected file uploads/downloads, real-time chat, host controls, and Vite production build.

### Live Demonstration Checklist
1. Start MongoDB, backend (`cd server && npm run dev`), and frontend (`cd client && npm run dev`).
2. Register two accounts (Host & Participant), create/schedule a meeting, and copy or email the `/join/:meetingId` invite link.
3. Open a private/incognito window to join as a **Guest**, verify the waiting-room approval/rejection flow from the Host's **Participants Panel**.
4. Test mic/camera toggles, screen sharing, real-time chat, protected file upload/download, local `.webm` recording download, participant removal (verifying re-entry is blocked), and **End Meeting for Everyone**.
