import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AlertTriangle, BellRing, X } from 'lucide-react';
import { apiRequest } from './lib/api';
import { BackToTop } from './components/BackToTop';
import { CineConciergeDrawer } from './components/CineConciergeDrawer';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedbackModal } from './components/FeedbackModal';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { NotificationDrawer } from './components/NotificationDrawer';
import { PageLoadingBar } from './components/PageLoadingBar';
import { ScrollProgressBar } from './components/ScrollProgressBar';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider, useSocket } from './context/SocketContext';
import { ThemeProvider } from './context/ThemeContext';
import { AdminCredentialsLoginPage } from './pages/AdminCredentialsLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AuthPage } from './pages/AuthPage';
import { HomePage } from './pages/HomePage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PaymentPage } from './pages/PaymentPage';
import { ProfilePage } from './pages/ProfilePage';
import { SeatSelectionPage } from './pages/SeatSelectionPage';
import { ShowtimesPage } from './pages/ShowtimesPage';
import { TitleDetailsPage } from './pages/TitleDetailsPage';

function AppShell() {
  const [notifOpen, setNotifOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [maintenanceInfo, setMaintenanceInfo] = useState<{ active: boolean; message: string }>({
    active: false,
    message: '',
  });
  const { activeToast, dismissToast } = useSocket();
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');

  // Scroll cleanly to top on route navigation
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  // Check global maintenance mode status
  useEffect(() => {
    void apiRequest<{ maintenanceMode: boolean; maintenanceMessage: string }>('/api/site-status')
      .then((res) =>
        setMaintenanceInfo({
          active: Boolean(res.maintenanceMode),
          message: res.maintenanceMessage || '',
        })
      )
      .catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-white dark:bg-[#09090B] text-slate-900 dark:text-zinc-100 transition-colors duration-200">
      <PageLoadingBar />
      <ScrollProgressBar />
      <Header
        onOpenNotifications={() => setNotifOpen(true)}
        onOpenCommandPalette={() => setCommandOpen(true)}
      />
      {maintenanceInfo.active && !isAdminRoute && (
        <div
          role="status"
          className="bg-rose-500/15 border-b border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{maintenanceInfo.message || 'Scheduled maintenance is in progress.'}</span>
        </div>
      )}
      <main className="flex-1 min-w-0 w-full">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/title/:id" element={<TitleDetailsPage />} />
          <Route path="/showtimes" element={<ShowtimesPage />} />
          <Route path="/seats/:screeningId" element={<SeatSelectionPage />} />
          <Route path="/checkout" element={<PaymentPage />} />
          <Route path="/bookings" element={<MyBookingsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin/credentials-login" element={<AdminCredentialsLoginPage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      {!isAdminRoute && <Footer onOpenFeedback={() => setFeedbackOpen(true)} />}
      <NotificationDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
      <BackToTop />
      <CineConciergeDrawer />

      {activeToast && (
        <div
          role="status"
          className="fixed bottom-5 left-5 z-50 max-w-sm rounded-2xl border border-amber-500/40 bg-white dark:bg-zinc-900 shadow-2xl p-4 flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-zinc-950 dark:text-white">
              {activeToast.title}
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
              {activeToast.message}
            </p>
            <button
              type="button"
              onClick={() => {
                dismissToast();
                setNotifOpen(true);
              }}
              className="mt-1.5 text-[11px] font-semibold text-amber-500 hover:underline"
            >
              View in Notifications
            </button>
          </div>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <SocketProvider>
            <BrowserRouter>
              <AppShell />
            </BrowserRouter>
          </SocketProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
