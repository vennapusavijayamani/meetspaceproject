import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/Toast';
import ProtectedRoute from './components/ProtectedRoute';

import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import CreateMeetingPage from './pages/CreateMeetingPage';
import ScheduleMeetingPage from './pages/ScheduleMeetingPage';
import JoinMeetingPage from './pages/JoinMeetingPage';
import MeetingRoomPage from './pages/MeetingRoomPage';
import HistoryPage from './pages/HistoryPage';
import ProfilePage from './pages/ProfilePage';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/create-meeting"
              element={
                <ProtectedRoute>
                  <CreateMeetingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/schedule-meeting"
              element={
                <ProtectedRoute>
                  <ScheduleMeetingPage />
                </ProtectedRoute>
              }
            />

            {/* Join & Room routes support both registered users and guests */}
            <Route path="/join" element={<JoinMeetingPage />} />
            <Route path="/join/:meetingId" element={<JoinMeetingPage />} />
            <Route path="/meeting/:meetingId" element={<MeetingRoomPage />} />

            <Route
              path="/history"
              element={
                <ProtectedRoute>
                  <HistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
