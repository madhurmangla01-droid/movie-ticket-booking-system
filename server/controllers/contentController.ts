import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.ts';
import { contents, reviews, screenings, theatres, users } from '../models/store.ts';

export function listContent(req: AuthRequest, res: Response) {
  const {
    q,
    type,
    category,
    genre,
    language,
    city,
    seatType,
    format,
    date,
    minRating,
    maxPrice,
    comingSoon,
    sort = 'trending',
  } = req.query as Record<string, string | undefined>;

  const nowMs = Date.now();
  let results = contents.filter(
    (c) =>
      !c.archived &&
      (!c.visibleFrom || new Date(c.visibleFrom).getTime() <= nowMs)
  );

  if (q && q.trim()) {
    const query = q.trim().toLowerCase();
    if (req.user) {
      const u = users.get(req.user.uid);
      if (u) {
        u.recentSearches = [
          q.trim(),
          ...u.recentSearches.filter((s) => s.toLowerCase() !== query),
        ].slice(0, 6);
      }
    }
    results = results.filter(
      (c) =>
        c.title.toLowerCase().includes(query) ||
        c.tagline.toLowerCase().includes(query) ||
        c.category.toLowerCase().includes(query) ||
        (c.categories && c.categories.some((cat) => cat.toLowerCase().includes(query))) ||
        c.genres.some((g) => g.toLowerCase().includes(query)) ||
        c.cast.some((m) => m.name.toLowerCase().includes(query)) ||
        c.director.toLowerCase().includes(query)
    );
  }

  if (type && type !== 'all') {
    results = results.filter((c) => c.type === type);
  }
  if (category && category !== 'all') {
    const catLower = category.toLowerCase();
    if (catLower === 'trending movies') {
      results = results.filter(
        (c) =>
          c.trending ||
          c.category.toLowerCase() === catLower ||
          Boolean(c.categories?.some((cat) => cat.toLowerCase() === catLower))
      );
    } else if (catLower === 'new movies') {
      results = results.filter(
        (c) =>
          c.isNewRelease ||
          c.category.toLowerCase() === catLower ||
          Boolean(c.categories?.some((cat) => cat.toLowerCase() === catLower))
      );
    } else {
      results = results.filter(
        (c) =>
          c.category.toLowerCase() === catLower ||
          (c.categories && c.categories.some((cat) => cat.toLowerCase() === catLower))
      );
    }
  }
  if (genre && genre !== 'all') {
    results = results.filter((c) =>
      c.genres.some((g) => g.toLowerCase() === genre.toLowerCase())
    );
  }
  if (language && language !== 'all') {
    results = results.filter((c) =>
      c.language.toLowerCase().includes(language.toLowerCase())
    );
  }
  if (format && format !== 'all') {
    results = results.filter((c) => c.formats.includes(format));
  }
  if (comingSoon === 'true') {
    results = results.filter((c) => c.comingSoon);
  } else if (comingSoon === 'false') {
    results = results.filter((c) => !c.comingSoon);
  }

  if (minRating) {
    const minR = Number(minRating);
    if (!Number.isNaN(minR)) {
      results = results.filter((c) => c.rating >= minR);
    }
  }

  if (date || maxPrice || (city && city !== 'all') || (seatType && seatType !== 'all')) {
    const maxP = maxPrice ? Number(maxPrice) : undefined;
    const validIds = new Set(
      screenings
        .filter((s) => {
          if (s.cancelled) return false;
          if (date && s.showDate !== date) return false;
          if (city && city !== 'all' && s.city.toLowerCase() !== city.toLowerCase()) return false;
          if (maxP && !Number.isNaN(maxP) && s.priceMap.Standard > maxP) return false;
          if (seatType && seatType !== 'all') {
            const tierKey = seatType as 'Standard' | 'Premium' | 'Recliner';
            const tierPrice = s.priceMap[tierKey];
            if (!tierPrice) return false;
            if (maxP && !Number.isNaN(maxP) && tierPrice > maxP) return false;
          }
          return true;
        })
        .map((s) => s.contentId)
    );
    results = results.filter((c) => c.comingSoon || validIds.has(c.id));
  }

  if (sort === 'rating') {
    results = [...results].sort((a, b) => b.rating - a.rating);
  } else if (sort === 'newest') {
    results = [...results].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  } else {
    results = [...results].sort((a, b) => Number(b.trending) - Number(a.trending) || b.rating - a.rating);
  }

  res.json({ items: results });
}

export function getSearchSuggestions(req: AuthRequest, res: Response) {
  const q = String(req.query.q || '').trim().toLowerCase();
  const active = contents.filter((c) => !c.archived);

  if (!q) {
    const userRecent = req.user ? users.get(req.user.uid)?.recentSearches || [] : [];
    return res.json({
      trendingSearches: ['RRR', 'Jawan', 'Dune: Part Two', 'Stranger Things', 'Inside Out 2'],
      recentSearches: userRecent,
      suggestions: [],
    });
  }

  const titleMatches = active
    .filter((c) => c.title.toLowerCase().includes(q) || c.category.toLowerCase().includes(q))
    .slice(0, 4)
    .map((c) => ({ kind: 'title', label: c.title, sub: `${c.category} · ${c.genres.join(', ')}`, id: c.id }));

  const castMatches: { kind: string; label: string; sub: string; id: string }[] = [];
  for (const c of active) {
    for (const member of c.cast) {
      if (member.name.toLowerCase().includes(q)) {
        castMatches.push({ kind: 'cast', label: member.name, sub: `in ${c.title}`, id: c.id });
      }
    }
  }

  const theatreMatches = theatres
    .filter((t) => t.name.toLowerCase().includes(q) || t.city.toLowerCase().includes(q))
    .map((t) => ({ kind: 'theatre', label: `${t.name} (${t.city})`, sub: 'Cinema Venue', id: t.id }));

  res.json({
    trendingSearches: ['RRR', 'Jawan', 'Dune: Part Two', 'Stranger Things', 'Inside Out 2'],
    recentSearches: req.user ? users.get(req.user.uid)?.recentSearches || [] : [],
    suggestions: [...titleMatches, ...castMatches.slice(0, 3), ...theatreMatches].slice(0, 8),
  });
}

export function getContentDetails(req: AuthRequest, res: Response) {
  const { id } = req.params;
  const item = contents.find((c) => c.id === id && !c.archived);
  if (!item) {
    return res.status(404).json({ error: 'Title not found.' });
  }

  if (req.user) {
    const u = users.get(req.user.uid);
    if (u) {
      u.recentlyViewed = [item.id, ...u.recentlyViewed.filter((x) => x !== item.id)].slice(0, 8);
    }
  }

  const itemReviews = reviews.filter((r) => r.contentId === item.id && r.status === 'approved');
  const avgRating =
    itemReviews.length > 0
      ? Number((itemReviews.reduce((acc, r) => acc + r.rating, 0) / itemReviews.length).toFixed(1))
      : item.rating;

  const itemCats = new Set([item.category, ...(item.categories || [])]);
  const similar = contents
    .filter(
      (c) =>
        c.id !== item.id &&
        !c.archived &&
        (itemCats.has(c.category) ||
          c.categories?.some((cat) => itemCats.has(cat)) ||
          c.genres.some((g) => item.genres.includes(g)))
    )
    .slice(0, 4);

  res.json({
    item: {
      ...item,
      rating: avgRating,
      reviewCount: item.reviewCount + itemReviews.length,
    },
    similar,
  });
}

export function getPersonalizedDiscovery(req: AuthRequest, res: Response) {
  const active = contents.filter((c) => !c.archived && !c.comingSoon);
  const recentlyViewedIds = req.user ? users.get(req.user.uid)?.recentlyViewed || [] : [];

  const recentlyViewed = recentlyViewedIds
    .map((id) => active.find((c) => c.id === id))
    .filter(Boolean);

  const lastWatched = recentlyViewed[0];
  const becauseYouWatched = lastWatched
    ? active.filter(
        (c) =>
          c.id !== lastWatched.id &&
          c.genres.some((g) => lastWatched.genres.includes(g))
      ).slice(0, 6)
    : active.filter((c) => c.genres.includes('Action') || c.genres.includes('Thriller')).slice(0, 6);

  const popularInTheatres = active.filter((c) => c.trending).slice(0, 6);

  res.json({
    recommendedForYou: active.slice().sort((a, b) => b.rating - a.rating).slice(0, 6),
    becauseYouWatched,
    becauseYouWatchedAnchor: lastWatched?.title || 'RRR',
    popularInTheatres,
    recentlyViewed,
  });
}

export function toggleWatchlist(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to save titles to your watchlist.' });
  const u = users.get(req.user.uid);
  if (!u) return res.status(404).json({ error: 'User not found' });
  const { contentId } = req.params;
  if (!contents.some((c) => c.id === contentId)) {
    return res.status(404).json({ error: 'Title not found.' });
  }
  const exists = u.watchlist.includes(contentId);
  if (req.method === 'DELETE' || exists) {
    u.watchlist = u.watchlist.filter((id) => id !== contentId);
  } else {
    u.watchlist.push(contentId);
  }
  res.json({ watchlist: u.watchlist, saved: u.watchlist.includes(contentId) });
}

export function toggleReminder(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to set release reminders.' });
  const u = users.get(req.user.uid);
  if (!u) return res.status(404).json({ error: 'User not found' });
  const { contentId } = req.params;
  const exists = u.reminders.includes(contentId);
  if (req.method === 'DELETE' || exists) {
    u.reminders = u.reminders.filter((id) => id !== contentId);
  } else {
    u.reminders.push(contentId);
  }
  res.json({ reminders: u.reminders, reminded: u.reminders.includes(contentId) });
}
