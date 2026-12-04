import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  BellRing,
  ChevronLeft,
  ChevronRight,
  Film,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Ticket,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { BackButton } from '../components/BackButton';
import { ContentCard } from '../components/ContentCard';
import { TitleArtwork } from '../components/TitleArtwork';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../lib/api';
import { ContentCategory, ContentItem } from '../types/cineverse';

interface Suggestion {
  kind: string;
  label: string;
  sub: string;
  id: string;
}

const GENRES = [
  'all',
  'Action',
  'Comedy',
  'Drama',
  'Sci-Fi',
  'Adventure',
  'Thriller',
  'Horror',
  'Folklore',
  'Mythology',
  'Period Epic',
  'Crime',
  'Animation',
  'Family',
  'Musical',
];
const FORMATS = ['all', 'IMAX 2D', 'IMAX 3D', 'Dolby Atmos', '4DX', '3D', '2D'];
const CITIES = ['all', 'Mumbai', 'Delhi', 'Bengaluru', 'Hyderabad', 'Chennai', 'Pune', 'Kolkata'];
const LANGUAGES = ['all', 'Hindi', 'English', 'Telugu', 'Tamil', 'Kannada', 'Malayalam'];
const SEAT_TYPES = ['all', 'Standard', 'Premium', 'Recliner'];
const CATEGORY_TABS: { id: 'all' | ContentCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'Trending Movies', label: 'Trending Movies' },
  { id: 'New Movies', label: 'New Movies' },
  { id: 'TV Shows', label: 'TV Shows' },
  { id: 'Bollywood', label: 'Bollywood' },
  { id: 'Hollywood', label: 'Hollywood' },
  { id: 'South Indian Movies', label: 'South Indian Movies' },
  { id: 'Funny Movies', label: 'Funny Movies' },
  { id: 'Cartoon', label: 'Cartoon' },
  { id: 'Action & Adventure', label: 'Action & Adventure' },
  { id: 'Sci-Fi & Thrillers', label: 'Sci-Fi & Thrillers' },
];

function belongsToCategory(item: ContentItem, cat: ContentCategory) {
  if (cat === 'Trending Movies') {
    return item.trending || item.category === cat || Boolean(item.categories?.includes(cat));
  }
  return item.category === cat || Boolean(item.categories?.includes(cat));
}

function ShelfRow({
  title,
  subtitle,
  items,
  onSelectCategory,
  showRanks = false,
}: {
  title: string;
  subtitle?: string;
  items: ContentItem[];
  onSelectCategory?: () => void;
  showRanks?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  if (items.length === 0) return null;

  const scroll = (dir: -1 | 1) => {
    ref.current?.scrollBy({ left: dir * 560, behavior: 'smooth' });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-1 h-6 rounded-full bg-amber-500 mt-1 shrink-0" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                {title}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-slate-100 dark:bg-zinc-800/90 text-slate-600 dark:text-zinc-300 border border-slate-200/80 dark:border-zinc-700/70">
                {items.length}
              </span>
            </div>
            {subtitle && (
              <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onSelectCategory && (
            <button
              type="button"
              onClick={onSelectCategory}
              className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline mr-2 whitespace-nowrap"
            >
              View All →
            </button>
          )}
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scroll(-1)}
              aria-label={`Scroll ${title} left`}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-slate-700 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-500 transition-colors shadow-xs dark:shadow-none"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scroll(1)}
              aria-label={`Scroll ${title} right`}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-slate-700 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-500 transition-colors shadow-xs dark:shadow-none"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="relative">
        <div
          ref={ref}
          className="flex gap-5 overflow-x-auto no-scrollbar pb-2 snap-x"
        >
          {items.map((item, idx) => (
            <div key={item.id} className="w-[180px] sm:w-[214px] shrink-0 snap-start">
              <ContentCard item={item} rank={showRanks ? idx + 1 : undefined} />
            </div>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white dark:from-[#09090B] to-transparent"
        />
      </div>
    </section>
  );
}

export function HomePage() {
  const { user, toggleReminder, updateProfile } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [allItems, setAllItems] = useState<ContentItem[]>([]);
  const [filteredItems, setFilteredItems] = useState<ContentItem[]>([]);
  const [personalized, setPersonalized] = useState<{
    recommendedForYou: ContentItem[];
    becauseYouWatched: ContentItem[];
    becauseYouWatchedAnchor: string;
    popularInTheatres: ContentItem[];
    recentlyViewed: ContentItem[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [search, setSearch] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [trendingSearches, setTrendingSearches] = useState<string[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const initialCat = searchParams.get('category') || 'all';
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCat);
  const [genreFilter, setGenreFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [seatTypeFilter, setSeatTypeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('0');
  const [sortBy, setSortBy] = useState('trending');
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    const paramCat = searchParams.get('category');
    if (paramCat && paramCat !== categoryFilter) {
      setCategoryFilter(paramCat);
    }
  }, [searchParams]);

  const isFiltering =
    search.trim().length > 0 ||
    categoryFilter !== 'all' ||
    genreFilter !== 'all' ||
    formatFilter !== 'all' ||
    cityFilter !== 'all' ||
    languageFilter !== 'all' ||
    seatTypeFilter !== 'all' ||
    dateFilter !== '' ||
    maxPrice !== '' ||
    minRating !== '0';

  const handleSelectCategory = (catId: string) => {
    setCategoryFilter(catId);
    if (catId === 'all') {
      searchParams.delete('category');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ category: catId }, { replace: true });
    }
  };

  const handleDashboardDarkModeToggle = () => {
    const nextMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    if (user) {
      void updateProfile({ theme: nextMode }).catch(() => {});
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [catalogRes, persRes] = await Promise.all([
          apiRequest<{ items: ContentItem[] }>('/api/content'),
          apiRequest<{
            recommendedForYou: ContentItem[];
            becauseYouWatched: ContentItem[];
            becauseYouWatchedAnchor: string;
            popularInTheatres: ContentItem[];
            recentlyViewed: ContentItem[];
          }>('/api/content/personalized'),
        ]);
        if (!cancelled) {
          setAllItems(catalogRes.items);
          setFilteredItems(catalogRes.items);
          setPersonalized(persRes);
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load catalog');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (categoryFilter !== 'all') params.set('category', categoryFilter);
    if (genreFilter !== 'all') params.set('genre', genreFilter);
    if (formatFilter !== 'all') params.set('format', formatFilter);
    if (cityFilter !== 'all') params.set('city', cityFilter);
    if (languageFilter !== 'all') params.set('language', languageFilter);
    if (seatTypeFilter !== 'all') params.set('seatType', seatTypeFilter);
    if (dateFilter) params.set('date', dateFilter);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (minRating !== '0') params.set('minRating', minRating);
    params.set('sort', sortBy);

    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ items: ContentItem[] }>(`/api/content?${params.toString()}`);
        setFilteredItems(res.items);
      } catch {
        // retain current list
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [
    search,
    categoryFilter,
    genreFilter,
    formatFilter,
    cityFilter,
    languageFilter,
    seatTypeFilter,
    dateFilter,
    maxPrice,
    minRating,
    sortBy,
  ]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{
          suggestions: Suggestion[];
          trendingSearches: string[];
          recentSearches: string[];
        }>(`/api/content/suggestions?q=${encodeURIComponent(search)}`);
        setSuggestions(res.suggestions);
        setTrendingSearches(res.trendingSearches);
        setRecentSearches(res.recentSearches);
      } catch {
        // ignore
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const heroItems = useMemo(() => {
    const feat = allItems.filter((c) => c.featured && !c.comingSoon);
    return feat.length > 0 ? feat : allItems.slice(0, 3);
  }, [allItems]);

  useEffect(() => {
    if (heroItems.length <= 1 || heroPaused) return;
    const id = setInterval(() => {
      setHeroIdx((i) => (i + 1) % heroItems.length);
    }, 6500);
    return () => clearInterval(id);
  }, [heroItems.length, heroPaused]);

  const activeHero = heroItems[heroIdx % Math.max(1, heroItems.length)];

  const activeCatalog = allItems.filter((c) => !c.comingSoon);
  const comingSoonItems = allItems.filter((c) => c.comingSoon);
  const cartoonItems = activeCatalog.filter((c) => belongsToCategory(c, 'Cartoon'));

  const resetAllFilters = () => {
    setSearch('');
    handleSelectCategory('all');
    setGenreFilter('all');
    setFormatFilter('all');
    setCityFilter('all');
    setLanguageFilter('all');
    setSeatTypeFilter('all');
    setDateFilter('');
    setMaxPrice('');
    setMinRating('0');
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#09090B] transition-colors duration-200">
      {/* Main Dashboard Bar with Icon-Only Back Navigation & Icon-Only Theme Toggle */}
      <section className="border-b border-slate-200/80 dark:border-zinc-800/80 bg-gradient-to-r from-slate-50 via-white to-sky-50/50 dark:from-zinc-950 dark:via-zinc-950 dark:to-zinc-950 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs sm:text-sm">
            <BackButton onClick={isFiltering ? resetAllFilters : undefined} />
            <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-zinc-100">
              <Film className="w-4 h-4 text-amber-500" />
              <span>Now Showing: Movies, TV Shows & Cartoons</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
              {allItems.length} movies, series & cartoons
            </span>
            <button
              type="button"
              onClick={handleDashboardDarkModeToggle}
              aria-pressed={resolvedTheme === 'dark'}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-amber-400 hover:border-amber-500 transition-colors inline-flex items-center justify-center shadow-xs dark:shadow-none"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Editorial Hero Showcase */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <section
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          className="relative h-[460px] sm:h-[540px] rounded-3xl overflow-hidden bg-slate-950 border border-slate-200/80 dark:border-zinc-800/80 cinema-hero-glow"
        >
          {activeHero ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeHero.id}
                initial={{ opacity: 0.35, scale: 1.03 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0.35 }}
                transition={{ duration: 0.65, ease: 'easeOut' }}
                className="absolute inset-0"
              >
                <TitleArtwork item={activeHero} variant="backdrop" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/95 via-[#09090B]/70 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-black/25" />
              </motion.div>
            </AnimatePresence>
          ) : (
            <div className="absolute inset-0 cinema-shimmer bg-slate-900" />
          )}

          {heroItems.length > 1 && (
            <div className="hidden sm:flex items-center gap-2 absolute top-6 right-6 z-20">
              <button
                type="button"
                onClick={() => setHeroIdx((i) => (i - 1 + heroItems.length) % heroItems.length)}
                aria-label="Previous featured slide"
                className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white hover:bg-amber-500 hover:text-zinc-950 transition-colors flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setHeroIdx((i) => (i + 1) % heroItems.length)}
                aria-label="Next featured slide"
                className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white hover:bg-amber-500 hover:text-zinc-950 transition-colors flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="relative z-10 px-6 sm:px-10 lg:px-12 h-full flex flex-col justify-end pb-10 sm:pb-12">
            {activeHero && (
              <div className="max-w-2xl space-y-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 backdrop-blur-md text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  <span>Featured Premiere</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-100 font-medium">
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 backdrop-blur-md border border-white/15 text-amber-300">
                    {activeHero.category}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 backdrop-blur-md border border-white/15">
                    {activeHero.genres.slice(0, 2).join(' / ')}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 backdrop-blur-md border border-white/15 tabular-nums text-amber-300">
                    {activeHero.rating.toFixed(1)} ★
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 backdrop-blur-md border border-white/15 tabular-nums">
                    {activeHero.durationMinutes}m · {activeHero.ageRating}
                  </span>
                </div>

                <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold text-white tracking-tight text-balance">
                  {activeHero.title}
                </h1>

                <p className="text-sm sm:text-base text-zinc-200 leading-relaxed max-w-xl line-clamp-2">
                  {activeHero.synopsis}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate(`/title/${activeHero.id}`)}
                    className="px-6 py-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center gap-2 whitespace-nowrap shadow-sm"
                  >
                    <Ticket className="w-4 h-4" />
                    <span>Book Now</span>
                  </button>
                  <Link
                    to={`/title/${activeHero.id}`}
                    className="px-5 py-3 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 text-white font-medium text-sm hover:bg-white/20 transition-colors whitespace-nowrap"
                  >
                    Schedule & Cast
                  </Link>
                </div>
              </div>
            )}

            {heroItems.length > 1 && (
              <div className="mt-6 flex items-center gap-2">
                {heroItems.map((h, i) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setHeroIdx(i)}
                    aria-label={`Show featured slide ${h.title}`}
                    className={`h-1.5 rounded-full transition-all ${
                      i === heroIdx ? 'w-8 bg-amber-500' : 'w-2.5 bg-white/35 hover:bg-white/65'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Main Content Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
        {/* Search & Clean Category Navigation */}
        <section className="rounded-3xl border border-slate-200/90 dark:border-zinc-800/80 bg-white dark:bg-zinc-900/60 backdrop-blur-md p-4 sm:p-6 space-y-4 shadow-[0_10px_36px_-14px_rgba(15,23,42,0.08)] dark:shadow-none">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            {/* Search input with instant suggestions */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setShowSuggestions(false);
                    searchInputRef.current?.blur();
                  }
                }}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search movies, cartoons, cast, directors… (Press /)"
                className="w-full pl-10 pr-16 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/90 dark:bg-zinc-950 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500 transition-shadow"
              />
              {!search && (
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[10px] font-mono text-slate-400 dark:text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  /
                </kbd>
              )}
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {showSuggestions && (suggestions.length > 0 || trendingSearches.length > 0) && (
                <div className="absolute left-0 right-0 top-full mt-2 z-30 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl p-3 space-y-3">
                  {suggestions.length > 0 ? (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-500 px-2">
                        Instant Matches
                      </div>
                      {suggestions.map((s, i) => (
                        <button
                          key={i}
                          type="button"
                          onMouseDown={() => {
                            if (s.kind === 'title' || s.kind === 'cast') {
                              navigate(`/title/${s.id}`);
                            } else {
                              setSearch(s.label);
                            }
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 flex items-center justify-between text-sm"
                        >
                          <span className="font-medium text-slate-900 dark:text-zinc-100">
                            {s.label}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-zinc-500">{s.sub}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {recentSearches.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-500 px-2 mb-1">
                            Recent Searches
                          </div>
                          <div className="flex flex-wrap gap-1.5 px-2">
                            {recentSearches.map((term) => (
                              <button
                                key={term}
                                type="button"
                                onMouseDown={() => setSearch(term)}
                                className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-zinc-900 text-xs text-slate-700 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-400"
                              >
                                {term}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-500 px-2 mb-1">
                          Trending Searches
                        </div>
                        <div className="flex flex-wrap gap-1.5 px-2">
                          {trendingSearches.map((term) => (
                            <button
                              key={term}
                              type="button"
                              onMouseDown={() => setSearch(term)}
                              className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-zinc-900 text-xs text-slate-700 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-400"
                            >
                              {term}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className={`px-4 py-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                showAdvanced
                  ? 'border-amber-500 text-amber-600 dark:text-amber-400 bg-amber-500/10'
                  : 'border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
              {[
                genreFilter !== 'all',
                formatFilter !== 'all',
                cityFilter !== 'all',
                languageFilter !== 'all',
                seatTypeFilter !== 'all',
                Boolean(maxPrice),
                minRating !== '0',
                Boolean(dateFilter),
              ].filter(Boolean).length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-bold tabular-nums">
                  {[
                    genreFilter !== 'all',
                    formatFilter !== 'all',
                    cityFilter !== 'all',
                    languageFilter !== 'all',
                    seatTypeFilter !== 'all',
                    Boolean(maxPrice),
                    minRating !== '0',
                    Boolean(dateFilter),
                  ].filter(Boolean).length}
                </span>
              )}
            </button>
          </div>

          {/* Clean Universal Category Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectCategory(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                  categoryFilter === tab.id
                    ? 'bg-slate-950 text-white border-slate-950 dark:bg-amber-500 dark:text-zinc-950 dark:border-amber-500 shadow-xs'
                    : 'bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-amber-500/60 hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {showAdvanced && (
            <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">City</label>
                <select
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c === 'all' ? 'All Cities' : c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">Language</label>
                <select
                  value={languageFilter}
                  onChange={(e) => setLanguageFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l === 'all' ? 'All Languages' : l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">Seat Tier</label>
                <select
                  value={seatTypeFilter}
                  onChange={(e) => setSeatTypeFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  {SEAT_TYPES.map((s) => (
                    <option key={s} value={s}>
                      {s === 'all' ? 'Any Tier' : s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">Max Price (₹)</label>
                <select
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  <option value="">Any Budget</option>
                  <option value="250">Up to ₹250</option>
                  <option value="350">Up to ₹350</option>
                  <option value="500">Up to ₹500</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">Genre</label>
                <select
                  value={genreFilter}
                  onChange={(e) => setGenreFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  {GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g === 'all' ? 'All Genres' : g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">Format</label>
                <select
                  value={formatFilter}
                  onChange={(e) => setFormatFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  {FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f === 'all' ? 'All Formats' : f}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">Min Rating</label>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  <option value="0">Any Rating</option>
                  <option value="4.7">4.7 ★ & up</option>
                  <option value="4.8">4.8 ★ & up</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-500 mb-1">Sort By</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-2 text-xs"
                >
                  <option value="trending">Trending</option>
                  <option value="rating">Top Rated</option>
                  <option value="newest">New Releases</option>
                </select>
              </div>
            </div>
          )}
        </section>

        {error && (
          <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-5">
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-600 dark:text-amber-400">
                <span>Loading movies, showtimes &amp; dashboard…</span>
                <span>Please wait</span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500 cinema-shimmer" />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="space-y-3">
                  <div className="aspect-[3/4] rounded-2xl cinema-shimmer border border-slate-200/70 dark:border-zinc-800/70" />
                  <div className="h-3 w-3/4 rounded-full cinema-shimmer" />
                  <div className="h-2.5 w-1/2 rounded-full cinema-shimmer" />
                </div>
              ))}
            </div>
          </div>
        ) : isFiltering ? (
          <section className="space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <BackButton onClick={resetAllFilters} />
                <h2 className="font-display text-2xl font-bold">
                  {categoryFilter !== 'all' ? `${categoryFilter} (${filteredItems.length})` : `Matching Titles (${filteredItems.length})`}
                </h2>
              </div>
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
              >
                Reset Filters
              </button>
            </div>
            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/40 p-12 text-center space-y-2">
                <p className="font-medium text-slate-900 dark:text-zinc-100">No titles match your filters</p>
                <p className="text-sm text-slate-500 dark:text-zinc-500">Try clearing a category, city, or genre filter to see all screenings.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                {filteredItems.map((item) => (
                  <ContentCard key={item.id} item={item} />
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="space-y-12">
            <ShelfRow
              title="Trending Movies"
              subtitle="Most booked blockbusters across IMAX, Dolby Atmos, and 4DX"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'Trending Movies'))}
              onSelectCategory={() => handleSelectCategory('Trending Movies')}
              showRanks
            />

            <ShelfRow
              title="New Movies"
              subtitle="Latest theatrical releases now playing"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'New Movies'))}
              onSelectCategory={() => handleSelectCategory('New Movies')}
            />

            <ShelfRow
              title="TV Shows"
              subtitle="Bingeworthy seasons & theatrical finale marathons on the big screen"
              items={activeCatalog.filter((c) => c.type === 'tv' || belongsToCategory(c, 'TV Shows'))}
              onSelectCategory={() => handleSelectCategory('TV Shows')}
            />

            <ShelfRow
              title="Bollywood"
              subtitle="Hindi blockbusters, mass entertainers & beloved comedies"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'Bollywood'))}
              onSelectCategory={() => handleSelectCategory('Bollywood')}
            />

            <ShelfRow
              title="Hollywood"
              subtitle="Sci-fi spectacles, action crossovers & comedy classics"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'Hollywood'))}
              onSelectCategory={() => handleSelectCategory('Hollywood')}
            />

            <ShelfRow
              title="South Indian Movies"
              subtitle="Pan-Indian blockbusters, action epics & folklore thrillers"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'South Indian Movies'))}
              onSelectCategory={() => handleSelectCategory('South Indian Movies')}
            />

            <ShelfRow
              title="Funny Movies"
              subtitle="Laugh-out-loud comedies across Bollywood, Hollywood & animation"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'Funny Movies'))}
              onSelectCategory={() => handleSelectCategory('Funny Movies')}
            />

            {/* Dedicated Cartoon Showcase */}
            <section className="rounded-3xl border border-slate-200/90 dark:border-zinc-800/90 bg-gradient-to-br from-sky-50/70 via-white to-amber-50/50 dark:from-zinc-900/50 dark:via-zinc-900/50 dark:to-zinc-900/50 p-6 sm:p-8 space-y-6 shadow-[0_10px_36px_-14px_rgba(15,23,42,0.07)] dark:shadow-none">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Animated Cinema & Family Screenings</span>
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                    Cartoon
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-0.5">
                    Pixar, Spider-Verse, martial arts comedy, and timeless animated classics
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectCategory('Cartoon')}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-amber-500 transition-colors self-start sm:self-auto"
                >
                  Explore All Cartoons
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
                {cartoonItems.map((item) => (
                  <ContentCard key={item.id} item={item} />
                ))}
              </div>
            </section>

            <ShelfRow
              title="Action & Adventure"
              subtitle="High-stakes epics and adrenaline-charged cinema"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'Action & Adventure'))}
              onSelectCategory={() => handleSelectCategory('Action & Adventure')}
            />

            <ShelfRow
              title="Sci-Fi & Thrillers"
              subtitle="Cosmic voyages, futuristic epics & edge-of-seat thrillers"
              items={activeCatalog.filter((c) => belongsToCategory(c, 'Sci-Fi & Thrillers'))}
              onSelectCategory={() => handleSelectCategory('Sci-Fi & Thrillers')}
            />

            {personalized && personalized.recentlyViewed.length > 0 && (
              <ShelfRow
                title="Continue Browsing"
                subtitle="Titles you viewed recently"
                items={personalized.recentlyViewed}
              />
            )}

            {personalized && (
              <ShelfRow
                title="Popular in Theatres Now"
                subtitle="Playing today across IMAX Laser, Dolby Atmos, and 4DX screens"
                items={personalized.popularInTheatres}
              />
            )}

            {personalized && (
              <ShelfRow
                title={`Because You Watched ${personalized.becauseYouWatchedAnchor}`}
                subtitle="Recommended pairings matched by mood and genre"
                items={personalized.becauseYouWatched}
              />
            )}

            {/* Coming Soon with Reminder Buttons */}
            {comingSoonItems.length > 0 && (
              <section className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
                    Coming Soon
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-zinc-400">
                    Set a release reminder to get notified when advance booking opens.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {comingSoonItems.map((item) => {
                    const reminded = Boolean(user?.reminders?.includes(item.id));
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden flex flex-col sm:flex-row shadow-[0_6px_24px_-10px_rgba(15,23,42,0.08)] dark:shadow-none"
                      >
                        <Link to={`/title/${item.id}`} className="sm:w-44 aspect-[3/4] shrink-0 block">
                          <TitleArtwork item={item} variant="poster" />
                        </Link>
                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div>
                            <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
                              {item.category} · Releasing {item.releaseDate}
                            </div>
                            <Link to={`/title/${item.id}`}>
                              <h3 className="font-display text-xl font-bold mt-1 text-slate-950 dark:text-white hover:text-amber-500 transition-colors">
                                {item.title}
                              </h3>
                            </Link>
                            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-2 line-clamp-3 leading-relaxed">
                              {item.synopsis}
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!user) {
                                  navigate('/auth');
                                  return;
                                }
                                await toggleReminder(item);
                              }}
                              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                reminded
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                                  : 'bg-slate-950 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:opacity-90'
                              }`}
                            >
                              {reminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                              <span>{reminded ? 'Reminder Set' : 'Remind Me'}</span>
                            </button>
                            <Link
                              to={`/title/${item.id}`}
                              className="text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white"
                            >
                              View Details
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
