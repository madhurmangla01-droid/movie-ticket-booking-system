import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 420);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Back to top"
      title="Back to top"
      className="fixed bottom-20 right-5 z-30 w-10 h-10 rounded-full glass-surface border border-slate-200/90 dark:border-zinc-700/80 text-slate-700 dark:text-zinc-200 hover:border-amber-500 hover:text-amber-500 shadow-lg flex items-center justify-center transition-all duration-200 hover:-translate-y-0.5 active:scale-95"
    >
      <ArrowUp className="w-4 h-4" />
    </button>
  );
}
