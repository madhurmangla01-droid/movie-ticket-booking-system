import { Bookmark, BookmarkCheck, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ContentItem } from '../types/cineverse';
import { TitleArtwork } from './TitleArtwork';

interface Props {
  item: ContentItem;
  rank?: number;
}

function formatRuntime(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function ContentCard({ item, rank }: Props) {
  const { user, toggleWatchlist } = useAuth();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);

  const isSaved = Boolean(user?.watchlist?.includes(item.id));

  const handleSave = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate('/auth');
      return;
    }
    setSaving(true);
    try {
      await toggleWatchlist(item);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Link
      to={`/title/${item.id}`}
      className="group block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-2xl"
    >
      <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-slate-100 dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800/80 cinema-card-glow transition-all duration-300 ease-out group-hover:-translate-y-1.5 group-hover:border-amber-500/70 group-hover:shadow-[0_20px_42px_-16px_rgba(245,158,11,0.28)]">
        <TitleArtwork
          item={item}
          variant="poster"
          className="transition-transform duration-500 ease-out group-hover:scale-[1.05]"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/10 opacity-85 group-hover:opacity-95 transition-opacity" />

        {/* Top-left editorial badge or rank */}
        {typeof rank === 'number' ? (
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg text-xs font-display font-extrabold tabular-nums backdrop-blur-md border bg-amber-500 text-zinc-950 border-amber-300/60 shadow-sm">
            #{rank}
          </span>
        ) : (item.comingSoon || item.isNewRelease || item.trending) && (
          <span
            className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-bold tracking-wider uppercase backdrop-blur-md border ${
              item.comingSoon
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                : item.isNewRelease
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-amber-500/25 border-amber-400/40 text-amber-200'
            }`}
          >
            {item.comingSoon ? 'Coming Soon' : item.isNewRelease ? 'New' : 'Trending'}
          </span>
        )}

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          aria-label={isSaved ? `Remove ${item.title} from watchlist` : `Save ${item.title} to watchlist`}
          className="absolute top-3 right-3 w-9 h-9 rounded-lg bg-black/55 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-amber-500 hover:text-zinc-950 active:scale-90 transition-all"
        >
          {isSaved ? <BookmarkCheck className="w-4 h-4 text-amber-400 group-hover:text-current" /> : <Bookmark className="w-4 h-4" />}
        </button>

        <div className="absolute inset-x-0 bottom-0 p-3.5 text-white">
          <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-200 mb-1">
            <span className="truncate font-medium text-amber-300/95">{item.category}</span>
            {item.rating > 0 ? (
              <span className="inline-flex items-center gap-1 tabular-nums font-semibold text-amber-300 shrink-0">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                {item.rating.toFixed(1)}
              </span>
            ) : (
              <span className="text-amber-300 font-medium shrink-0">Coming Soon</span>
            )}
          </div>
          <h3 className="font-display font-semibold text-base leading-snug line-clamp-1 group-hover:text-amber-300 transition-colors">
            {item.title}
          </h3>
          <div className="mt-1.5 h-0 opacity-0 group-hover:h-5 group-hover:opacity-100 transition-all duration-200 flex items-center justify-between text-[11px] font-semibold text-amber-400">
            <span>Book Seats</span>
            <span>→</span>
          </div>
        </div>
      </div>

      {/* Zero-pill clean unboxed metadata */}
      <div className="mt-2.5 px-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400 truncate">
        <span className="truncate">{item.genres.slice(0, 2).join(' / ')}</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums shrink-0">{formatRuntime(item.durationMinutes)}</span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{item.ageRating}</span>
      </div>
    </Link>
  );
}
