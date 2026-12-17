const nodemailer = require('nodemailer');

let cachedTransporter = null;

function createTransporter() {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();

  if (host && user && pass) {
    return {
      mode: 'smtp',
      transporter: nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: { user, pass },
      }),
    };
  }

  // Fallback transport when SMTP credentials aren't configured so scheduling & invitations work end-to-end
  return {
    mode: 'preview',
    transporter: nodemailer.createTransport({
      jsonTransport: true,
    }),
  };
}

function getTransporter() {
  if (!cachedTransporter) {
    cachedTransporter = createTransporter();
  }
  return cachedTransporter;
}

async function sendMeetingInvitationEmail({ to, meeting, inviterName, joinLink }) {
  const { transporter, mode } = getTransporter();
  const from = process.env.SMTP_FROM || '"MeetSpace" <noreply@meetspace.app>';

  const scheduledText = meeting.scheduledAt
    ? new Date(meeting.scheduledAt).toLocaleString()
    : 'Instant / Ready Now';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #0b1120; color: #f8fafc; border-radius: 14px;">
      <h2 style="color: #a78bfa; margin-bottom: 8px;">MeetSpace Meeting Invitation</h2>
      <p style="color: #cbd5e1;"><strong>${inviterName}</strong> invited you to join a MeetSpace video conference.</p>
      <div style="background: #131c3a; padding: 16px; border-radius: 10px; margin: 18px 0; border: 1px solid rgba(148,163,184,0.2);">
        <p style="margin: 4px 0;"><strong>Topic:</strong> ${meeting.title}</p>
        <p style="margin: 4px 0;"><strong>Meeting ID:</strong> <code>${meeting.meetingId}</code></p>
        <p style="margin: 4px 0;"><strong>When:</strong> ${scheduledText}</p>
        ${meeting.passcode ? `<p style="margin: 4px 0;"><strong>Passcode:</strong> <code>${meeting.passcode}</code></p>` : ''}
        ${meeting.description ? `<p style="margin: 8px 0 0; color: #94a3b8;">${meeting.description}</p>` : ''}
      </div>
      <a href="${joinLink}" style="display: inline-block; padding: 12px 22px; background: #6366f1; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
        Join Meeting Room
      </a>
      <p style="margin-top: 16px; font-size: 12px; color: #94a3b8;">Or copy this link: ${joinLink}</p>
    </div>
  `;

  const info = await transporter.sendMail({
    from,
    to,
    subject: `MeetSpace Invite: ${meeting.title} (${meeting.meetingId})`,
    text: `${inviterName} invited you to "${meeting.title}". Meeting ID: ${meeting.meetingId}. When: ${scheduledText}. Join: ${joinLink}`,
    html,
  });

  return {
    mode,
    messageId: info.messageId || `local-${Date.now()}`,
    previewUrl: nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) || '' : '',
  };
}

module.exports = { sendMeetingInvitationEmail };
