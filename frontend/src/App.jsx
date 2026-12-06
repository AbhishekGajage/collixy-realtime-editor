// frontend/src/App.jsx
import { useEffect } from 'react';
import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom';
import { wakeUpBackend } from './services/api';
import { ThemeProvider } from './Context/ThemeContext.jsx';
import { UserProvider } from './Context/userContext.jsx';
import AuthCallback from './pages/AuthCallback';
import Dashboard from './pages/Dashboard';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import CreateRoom from './pages/CreateRoom.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { Toaster } from 'react-hot-toast';
import JoinRoom from './pages/JoinRoom.jsx';
import SessionDetail from './pages/SessionDetail.jsx';
import AboutUs from './pages/AboutUs.jsx';
import PrivacyPolicy from './pages/PrivacyPolicy.jsx';
import TermsOfService from './pages/TermsOfService.jsx';
import ScrollToTop from './components/common/ScrollToTop.jsx';
function App() {
  // Wake up Render free-tier backend as soon as any page of the site is opened,
  // and keep it warm while the user has the tab visibly open.
  useEffect(() => {
    wakeUpBackend();

    const keepAliveInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        wakeUpBackend({ force: true });
      }
    }, 10 * 60 * 1000);

    return () => clearInterval(keepAliveInterval);
  }, []);

  return (
    <ThemeProvider>
      <UserProvider>
        <Toaster
          position="top-center"
          reverseOrder={false}
          gutter={8}
          containerClassName=""
          containerStyle={{}}
          toastOptions={{
            // Define default options
            className: '',
            duration: 3000,
            style: {
              background: '#363636',
              color: '#fff',
            },
            // Default options for specific types
            success: {
              duration: 3000,
              theme: {
                primary: 'green',
                secondary: 'black',
              },
            },
          }}
        />
        <Router>
          <ScrollToTop />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/about" element={<AboutUs />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/dashboard" element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            } />
            <Route path="/dashboard/room/create" element={
              <ProtectedRoute>
                <CreateRoom />
              </ProtectedRoute>
            } />

            <Route path="/dashboard/room/join" element={
              <ProtectedRoute>
                <JoinRoom />
              </ProtectedRoute>
            } />

            {/* Shareable invite link. CreateRoom's "share" button hands out this
                URL, and JoinRoom reads :roomId from the params and auto-joins. */}
            <Route path="/room/:roomId" element={
              <ProtectedRoute>
                <JoinRoom />
              </ProtectedRoute>
            } />
            <Route path="/dashboard/session/:id" element={
              <ProtectedRoute>
                <SessionDetail />
              </ProtectedRoute>
            } />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Router>
      </UserProvider>
    </ThemeProvider>
  );
}

export default App;