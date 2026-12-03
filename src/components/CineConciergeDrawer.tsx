import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

const MODEL_OPTIONS = [
  { id: 'gemini-3.1-flash-lite', label: 'Fast' },
  { id: 'gemini-4-hydrogen', label: 'Standard' },
  { id: 'gemini-4-neon', label: 'Complex' },
  { id: 'gemini-4-carbon', label: 'Deep' },
];

const ROLE_OPTIONS = [
  { id: 'concierge', label: 'Ticket Concierge' },
  { id: 'critic', label: 'Film Analyst' },
  { id: 'family', label: 'Family Guide' },
];

export function CineConciergeDrawer() {
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState('gemini-4-hydrogen');
  const [roleMode, setRoleMode] = useState('concierge');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text: 'Hey! Welcome to CineVerse 🎬 Feel free to chat with me or tell me what genres, moods, or languages you’re into—I’ll recommend the best movies & shows for you!',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const sendQuickPrompt = async (promptText: string) => {
    if (loading) return;
    const nextMessages: ChatTurn[] = [...messages, { role: 'user', text: promptText }];
    setMessages(nextMessages);
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ reply: string }>('/api/gemini/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextMessages,
          model,
          roleMode,
        }),
      });
      setMessages([...nextMessages, { role: 'assistant', text: res.reply }]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach assistant.');
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    const nextMessages: ChatTurn[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextMessages);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const res = await apiRequest<{ reply: string }>('/api/gemini/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextMessages,
          model,
          roleMode,
        }),
      });
      setMessages([...nextMessages, { role: 'assistant', text: res.reply }]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach assistant.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open CineVerse Concierge"
        className="fixed bottom-5 right-5 z-40 px-4 py-3 rounded-full bg-amber-500 text-zinc-950 font-semibold text-sm shadow-[0_10px_28px_-6px_rgba(245,158,11,0.55)] hover:bg-amber-400 hover:-translate-y-0.5 active:scale-95 transition-all flex items-center gap-2"
      >
        <MessageSquare className="w-4 h-4" />
        <span className="whitespace-nowrap">Concierge</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-label="CineVerse Cinema Concierge"
            className="w-full max-w-md h-full bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800 flex flex-col"
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base text-zinc-950 dark:text-white">
                  CineVerse Concierge
                </h2>
                <p className="text-xs text-zinc-500">
                  Multi-turn cinema & booking assistant
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close concierge"
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-zinc-50 dark:bg-zinc-900/50">
              <div className="flex items-center gap-1 bg-zinc-200/70 dark:bg-zinc-800 p-1 rounded-lg">
                {ROLE_OPTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRoleMode(r.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      roleMode === r.id
                        ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                aria-label="Select reasoning speed"
                className="text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 px-2.5 py-1.5"
              >
                {MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} Mode
                  </option>
                ))}
              </select>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-amber-500 text-zinc-950 font-medium'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="text-xs text-zinc-500">Thinking…</div>
              )}
              {error && (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs">
                  {error}
                </div>
              )}
            </div>

            <div className="px-4 py-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-1.5">
              {['Recommend a movie', 'Comedy & Fun', 'Action & Sci-Fi', 'Let’s chat!'].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendQuickPrompt(chip)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-500 transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>

            <form
              onSubmit={sendMessage}
              className="p-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about movies, seats, or showtimes…"
                className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="p-2.5 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-50 transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
