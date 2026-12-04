import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { API_LOADING_EVENT, getActiveRequestsCount } from '../lib/api';

function hasPendingImages(): boolean {
  if (typeof document === 'undefined') return false;
  const imgs = Array.from(document.images);
  return imgs.some((img) => img.loading !== 'lazy' && !img.complete);
}

export function PageLoadingBar() {
  const { authReady } = useAuth();
  const [docReady, setDocReady] = useState(() =>
    typeof document !== 'undefined' ? document.readyState === 'complete' : true
  );
  const [activeRequests, setActiveRequests] = useState(() => getActiveRequestsCount());
  const [imagesPending, setImagesPending] = useState(false);
  const [progress, setProgress] = useState(12);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (document.readyState === 'complete') {
      setDocReady(true);
      return;
    }
    const onLoad = () => setDocReady(true);
    window.addEventListener('load', onLoad, { once: true });
    return () => window.removeEventListener('load', onLoad);
  }, []);

  useEffect(() => {
    const onApiChange = (e: Event) => {
      const detail = (e as CustomEvent<{ count: number }>).detail;
      setActiveRequests(detail?.count ?? getActiveRequestsCount());
    };
    window.addEventListener(API_LOADING_EVENT, onApiChange);
    return () => window.removeEventListener(API_LOADING_EVENT, onApiChange);
  }, []);

  useEffect(() => {
    const checkImages = () => setImagesPending(hasPendingImages());
    checkImages();
    const id = setInterval(checkImages, 200);
    return () => clearInterval(id);
  }, [activeRequests, docReady]);

  const isBusy = !docReady || !authReady || activeRequests > 0 || imagesPending;

  useEffect(() => {
    if (isBusy) {
      setVisible(true);
      setProgress((prev) => (prev < 20 ? 25 : prev));
      const interval = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 94) return prev;
          const step = prev < 55 ? 9 : prev < 82 ? 4 : 1.5;
          return Math.min(94, prev + step);
        });
      }, 150);
      return () => clearInterval(interval);
    }

    setProgress(100);
    const hideTimer = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 350);
    return () => clearTimeout(hideTimer);
  }, [isBusy]);

  if (!visible) return null;

  return (
    <>
      <div
        role="progressbar"
        aria-label="Loading CineVerse"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        className="fixed top-0 left-0 right-0 h-1.5 z-[70] bg-zinc-200/60 dark:bg-zinc-900/80 pointer-events-none overflow-hidden"
      >
        <div
          className="h-full bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500 transition-[width] duration-200 ease-out shadow-[0_0_14px_rgba(245,158,11,0.9)]"
          style={{ width: `${progress}%` }}
        />
      </div>

      {isBusy && (
        <div
          aria-live="polite"
          className="fixed top-3.5 left-1/2 -translate-x-1/2 z-[70] pointer-events-none px-3.5 py-1.5 rounded-full glass-surface border border-amber-500/40 shadow-xl flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-amber-300 tabular-nums"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
          <span>Loading CineVerse… {Math.round(progress)}%</span>
        </div>
      )}
    </>
  );
}
