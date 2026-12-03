import crypto from 'node:crypto';
import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth.ts';
import { bookings, contents, reviews } from '../models/store.ts';
import { pushNotification } from '../services/emailService.ts';
import { ReviewItem } from '../types/index.ts';

export function listReviews(req: Request, res: Response) {
  const { contentId } = req.params;
  const sort = String(req.query.sort || 'newest');

  let list = reviews.filter(
    (r) => r.contentId === contentId && r.status === 'approved'
  );

  if (sort === 'highest') {
    list = [...list].sort((a, b) => b.rating - a.rating);
  } else if (sort === 'helpful') {
    list = [...list].sort((a, b) => b.helpfulCount - a.helpfulCount);
  } else {
    list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const averageRating =
    list.length > 0
      ? Number((list.reduce((sum, r) => sum + r.rating, 0) / list.length).toFixed(1))
      : 0;

  res.json({
    reviews: list,
    totalCount: list.length,
    averageRating,
  });
}

export function createReview(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to submit feedback or reviews.' });
  }
  const { contentId } = req.params;
  const content = contents.find((c) => c.id === contentId);
  if (!content) return res.status(404).json({ error: 'Title not found.' });

  const { rating, comment, hasSpoiler } = req.body || {};
  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
  }
  if (!comment || typeof comment !== 'string' || comment.trim().length < 3) {
    return res.status(400).json({ error: 'Please write at least 3 characters for your feedback.' });
  }

  const hasConfirmedBooking = bookings.some(
    (b) =>
      b.userId === req.user!.uid &&
      b.contentId === contentId &&
      (b.bookingStatus === 'Confirmed' || b.bookingStatus === 'Completed')
  );

  const now = new Date().toISOString();
  const review: ReviewItem = {
    id: `rev_${crypto.randomBytes(6).toString('hex')}`,
    contentId,
    userId: req.user.uid,
    userName: req.user.displayName,
    userPhoto: req.user.photoURL,
    rating: numericRating,
    comment: comment.trim().slice(0, 1200),
    hasSpoiler: Boolean(hasSpoiler),
    verifiedBooking: hasConfirmedBooking,
    helpfulCount: 0,
    helpfulVoters: [],
    status: 'approved',
    createdAt: now,
    updatedAt: now,
  };

  reviews.unshift(review);

  const notification = pushNotification(
    req.user.uid,
    'Thank You for Your Feedback!',
    `Thank you for sharing your feedback on "${content.title}". We truly appreciate your input!`,
    'feedback'
  );

  res.status(201).json({ review, notification });
}

export function submitPlatformFeedback(req: AuthRequest, res: Response) {
  const { topic = 'General Experience', rating = 5, message } = req.body || {};
  if (!message || typeof message !== 'string' || message.trim().length < 3) {
    return res.status(400).json({ error: 'Please write at least 3 characters of feedback.' });
  }

  const numericRating = Math.min(5, Math.max(1, Number(rating) || 5));
  const now = new Date().toISOString();

  // Save into reviews archive under platform feedback so admins can also view it
  const feedbackEntry: ReviewItem = {
    id: `fb_${crypto.randomBytes(6).toString('hex')}`,
    contentId: 'platform-feedback',
    userId: req.user?.uid || 'guest',
    userName: req.user?.displayName || 'CineVerse Guest',
    rating: numericRating,
    comment: `[${String(topic).trim()}] ${message.trim().slice(0, 1200)}`,
    hasSpoiler: false,
    verifiedBooking: false,
    helpfulCount: 0,
    helpfulVoters: [],
    status: 'approved',
    createdAt: now,
    updatedAt: now,
  };
  reviews.unshift(feedbackEntry);

  const thankYouText = 'Thank you for your feedback! Your input helps us make CineVerse even better.';
  const notification = req.user
    ? pushNotification(req.user.uid, 'Thank You for Your Input!', thankYouText, 'feedback')
    : {
        id: `notif-${Date.now()}`,
        userId: 'guest',
        title: 'Thank You for Your Input!',
        message: thankYouText,
        type: 'feedback' as const,
        read: false,
        createdAt: now,
      };

  res.status(201).json({ ok: true, feedback: feedbackEntry, notification });
}

export function updateReview(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const review = reviews.find((r) => r.id === req.params.reviewId);
  if (!review) return res.status(404).json({ error: 'Review not found.' });
  if (review.userId !== req.user.uid && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You can only edit your own reviews.' });
  }

  const { rating, comment, hasSpoiler } = req.body || {};
  if (rating !== undefined) {
    const r = Number(rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) {
      return res.status(400).json({ error: 'Rating must be 1 to 5.' });
    }
    review.rating = r;
  }
  if (typeof comment === 'string' && comment.trim().length >= 3) {
    review.comment = comment.trim().slice(0, 1200);
  }
  if (typeof hasSpoiler === 'boolean') review.hasSpoiler = hasSpoiler;
  review.updatedAt = new Date().toISOString();

  res.json({ review });
}

export function deleteReview(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const idx = reviews.findIndex((r) => r.id === req.params.reviewId);
  if (idx === -1) return res.status(404).json({ error: 'Review not found.' });
  if (reviews[idx].userId !== req.user.uid && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Cannot delete another user’s review.' });
  }
  reviews.splice(idx, 1);
  res.json({ ok: true });
}

export function toggleHelpful(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to vote helpful.' });
  const review = reviews.find((r) => r.id === req.params.reviewId);
  if (!review) return res.status(404).json({ error: 'Review not found.' });

  const idx = review.helpfulVoters.indexOf(req.user.uid);
  if (idx === -1) {
    review.helpfulVoters.push(req.user.uid);
    review.helpfulCount += 1;
  } else {
    review.helpfulVoters.splice(idx, 1);
    review.helpfulCount = Math.max(0, review.helpfulCount - 1);
  }
  res.json({ helpfulCount: review.helpfulCount, voted: idx === -1 });
}
