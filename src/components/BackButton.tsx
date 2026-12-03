import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface BackButtonProps {
  onClick?: () => void;
  fallbackTo?: string;
  variant?: 'default' | 'overlay';
  className?: string;
}

export function BackButton({
  onClick,
  fallbackTo = '/',
  variant = 'default',
  className = '',
}: BackButtonProps) {
  const navigate = useNavigate();

  const handleBack = () => {
    if (onClick) {
      onClick();
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallbackTo);
    }
  };

  const baseStyle =
    variant === 'overlay'
      ? 'bg-black/55 hover:bg-amber-500 text-white hover:text-zinc-950 border-white/20 backdrop-blur-md'
      : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400 shadow-xs dark:shadow-none';

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Go back"
      title="Go back"
      className={`w-9 h-9 rounded-xl border inline-flex items-center justify-center transition-all shrink-0 ${baseStyle} ${className}`}
    >
      <ArrowLeft className="w-4 h-4" />
    </button>
  );
}
