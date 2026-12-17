import axios from 'axios';

const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL}/api`,
  withCredentials: true,
});
api.interceptors.request.use((config) => {
  const userToken = localStorage.getItem('meetspace_token');
  const guestToken = sessionStorage.getItem('meetspace_guest_token');
  const token = userToken || guestToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
};

export const userAPI = {
  getProfile: () => api.get('/users/profile'),
  updateProfile: (data) => api.put('/users/profile', data),
  changePassword: (data) => api.put('/users/password', data),
};

export const meetingAPI = {
  create: (data) => api.post('/meetings', data),
  getById: (meetingId) => api.get(`/meetings/${encodeURIComponent(meetingId)}`),
  update: (meetingId, data) => api.put(`/meetings/${encodeURIComponent(meetingId)}`, data),
  remove: (meetingId) => api.delete(`/meetings/${encodeURIComponent(meetingId)}`),
  sendInvitations: (meetingId, emails) =>
    api.post(`/meetings/${encodeURIComponent(meetingId)}/invitations`, { emails }),
  join: (meetingId, payload = {}) => {
    const body = typeof payload === 'string' ? { passcode: payload } : payload;
    return api.post(`/meetings/${encodeURIComponent(meetingId)}/join`, body);
  },
  getAgoraToken: (meetingId, uid) =>
    api.get(`/meetings/${encodeURIComponent(meetingId)}/agora-token`, { params: uid ? { uid } : {} }),
  getParticipants: (meetingId) => api.get(`/meetings/${encodeURIComponent(meetingId)}/participants`),
  approveParticipant: (meetingId, participantId) =>
    api.post(`/meetings/${encodeURIComponent(meetingId)}/participants/${participantId}/approve`),
  rejectParticipant: (meetingId, participantId) =>
    api.post(`/meetings/${encodeURIComponent(meetingId)}/participants/${participantId}/reject`),
  removeParticipant: (meetingId, participantId) =>
    api.post(`/meetings/${encodeURIComponent(meetingId)}/participants/${participantId}/remove`),
  leave: (meetingId) => api.post(`/meetings/${encodeURIComponent(meetingId)}/leave`),
  end: (meetingId) => api.post(`/meetings/${encodeURIComponent(meetingId)}/end`),
  toggleLock: (meetingId) => api.patch(`/meetings/${encodeURIComponent(meetingId)}/lock`),
  updateSettings: (meetingId, data) =>
    api.patch(`/meetings/${encodeURIComponent(meetingId)}/settings`, data),
  getHistory: (params) => api.get('/meetings/history', { params }),
  getMessages: (meetingId) => api.get(`/meetings/${encodeURIComponent(meetingId)}/messages`),
  listFiles: (meetingId) => api.get(`/meetings/${encodeURIComponent(meetingId)}/files`),
  uploadFile: (meetingId, file, text = '') => {
    const formData = new FormData();
    formData.append('file', file);
    if (text) formData.append('text', text);
    return api.post(`/meetings/${encodeURIComponent(meetingId)}/files`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  downloadFileByUrl: (fileUrl, { inline = false } = {}) => {
    const normalizedPath = fileUrl.startsWith('/api') ? fileUrl.slice(4) : fileUrl;
    return api.get(normalizedPath, {
      params: inline ? { inline: 1 } : {},
      responseType: 'blob',
    });
  },
};

export function extractMeetingIdFromInput(input) {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const parts = url.pathname.split('/').filter(Boolean);
      return (parts[parts.length - 1] || '').toLowerCase();
    }
  } catch {
    // Fallback
  }
  const parts = trimmed.split('/').filter(Boolean);
  return (parts[parts.length - 1] || '').toLowerCase();
}

export default api;
