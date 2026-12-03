import { useEffect, useState } from 'react';
import { MessageSquareHeart, Star, X } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../lib/api';
import { NotificationItem } from '../types/cineverse';

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
}

export function FeedbackModal({ open, onClose }: FeedbackModalProps) {
  const { pushLocalNotification } = useSocket();
  const [topic, setTopic] = useState('Movie Discovery & Categories');
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; notification: NotificationItem }>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({ topic, rating, message }),
      });
      if (res.notification) {
        pushLocalNotification(res.notification);
      }
      setMessage('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Submit Feedback"
        className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <MessageSquareHeart className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Share Your Feedback
              </h2>
              <p className="text-xs text-zinc-500">
                Tell us what you think about CineVerse
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback modal"
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Topic
            </label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
            >
              <option value="Movie Discovery & Categories">Movie Discovery & Categories</option>
              <option value="Ticket Booking & Seats">Ticket Booking & Seats</option>
              <option value="Showtime Schedules">Showtime Schedules</option>
              <option value="Profile & Experience">Profile & Experience</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Experience:</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                aria-label={`Rate ${n} stars`}
                className="p-1"
              >
                <Star
                  className={`w-5 h-5 ${
                    n <= rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-400'
                  }`}
                />
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Your Comments
            </label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share suggestions, theatre requests, or title recommendations…"
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {error && <div className="text-xs text-rose-500">{error}</div>}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : 'Submit Feedback'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
