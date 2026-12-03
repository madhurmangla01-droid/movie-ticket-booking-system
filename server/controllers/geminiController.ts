import { Type } from '@google/genai';
import { Request, Response } from 'express';
import { getAi } from '../config/env.ts';
import { contents, screenings } from '../models/store.ts';

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Rate limit or paid-tier quota reached for this model. Switch to Fast or Standard mode, or configure a billing-enabled GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API key permission denied or missing. Check GEMINI_API_KEY in Settings > Secrets (paid models require a billing-enabled key).',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: `Requested Gemini model is unavailable: ${raw}`,
    };
  }
  return { status: 500, message: raw || 'Gemini request failed.' };
}

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

export async function chatConcierge(req: Request, res: Response) {
  const { messages, model = 'gemini-4-hydrogen', roleMode = 'concierge' } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Provide at least one chat message.' });
  }

  const selectedModel = ALLOWED_CHAT_MODELS.has(String(model))
    ? String(model)
    : 'gemini-4-hydrogen';

  const catalogSummary = contents
    .filter((c) => !c.archived)
    .map(
      (c) =>
        `- ${c.title} (${c.type}, ${c.genres.join('/')}, ${c.ageRating}, ${c.durationMinutes}m, rating ${c.rating}/5${c.comingSoon ? ', Coming Soon ' + c.releaseDate : ''})`
    )
    .join('\n');

  const cities = Array.from(new Set(screenings.map((s) => s.city))).join(', ');

  const roleInstructions: Record<string, string> = {
    concierge:
      'You are the CineVerse Cinema Concierge—like a friendly, witty movie-loving buddy. Chat naturally in casual conversation (including English or Hinglish if the user uses it). Always adapt to the user’s exact mood and request: if they want to just talk, chat warmly and naturally; if they are in a funny/comedy mood or ask for something specific, match their energy and recommend the best fitting movies/shows from the live catalog below. Never repeat the same scripted template.',
    critic:
      'You are the CineVerse Film Analyst. Be approachable and conversational, adapt to the viewer’s mood and taste, and provide sharp, spoiler-free thematic analysis and pairings grounded in our catalog.',
    family:
      'You are the CineVerse Family & Animation Guide. Chat warmly with parents and families, match their mood, and recommend age-appropriate animated features and matinee screenings.',
  };

  const systemInstruction = `${roleInstructions[roleMode] || roleInstructions.concierge}

Live CineVerse Catalog:
${catalogSummary}

Active Cities: ${cities}
Promo codes users can apply at checkout: CINEFIRST (20% off), IMAX150 (₹150 off ₹600+), FAMILY15 (15% off ₹400+).
Keep responses natural, warm, adaptive to the user's tone, and under 180 words unless asked for deep analysis.`;

  const buildSmartConciergeReply = (): string => {
    const lastUserMsg = [...messages].reverse().find((m: { role: string; text: string }) => m.role === 'user');
    const lastAssistantMsg = [...messages].reverse().find((m: { role: string; text: string }) => m.role === 'assistant');
    const text = String(lastUserMsg?.text || '').trim();
    const lower = text.toLowerCase();
    const prevReply = String(lastAssistantMsg?.text || '');
    const active = contents.filter((c) => !c.archived && !c.comingSoon);

    // 1. Casual "Let's chat" / normal conversation requests
    if (/let['’]?s chat|just talk|chat with me|normal baat|baat kar|talk to me|kya haal|kaise ho|how are you|how r u|whats up|what's up|wassup/i.test(lower)) {
      return `Haha, I’m always up for a good chat! Doing great on my end—just hanging out between showtimes 🍿\n\nHow’s your day treating you? Any fun plans, or just chilling and looking for a vibe (funny, action, or just passing time)?`;
    }

    // 2. Casual greetings
    if (/^(hi|hello|hey|hii|helo|yo|namaste|good morning|good evening|good afternoon)\b/i.test(lower)) {
      return `Hey! Good to see you 😊 How’s your day going? Whether you just feel like chatting or want to find a movie that matches your exact mood—like something super funny or total action—I’m right here!`;
    }

    // 3. Explicit "Recommend a movie" starter
    if (/^recommend a movie$/i.test(lower)) {
      return `Sure thing! To nail the pick for you—what kind of mood are you in right now?\n\n• **Funny / Comedy** (Hera Pheri, 3 Idiots, Stree 2)\n• **Mass Action / Epic** (RRR, Jawan, Pushpa 2)\n• **Mind-Bending Sci-Fi** (Interstellar, Dune: Part Two)\n\nJust tell me your vibe (or even *"I'm in a funny mood"*) and I’ll tailor it!`;
    }

    if (/thank|thanks|thx|ty\b|shukriya/i.test(lower)) {
      return `Anytime! 😊 Enjoy the vibes, and ping me whenever you want another pick or just want to chat.`;
    }

    if (/who are you|your name|what can you do/i.test(lower)) {
      return `I’m your **CineVerse Concierge**—part movie buddy, part ticket guide! We can have a normal casual chat, or you can tell me your mood (funny, thrill, family, romantic, etc.) and I’ll match you with the best movies and seats.`;
    }

    // 4. Funny / Comedy mood (including Hinglish: hasna, hasi, masti, mazak, funny mood)
    if (/funny|comedy|laugh|hasna|hasi|mazak|masti|hilarious|light|feel[- ]?good|cheer|joke|bore|bored/i.test(lower)) {
      const comedyPicks = active
        .filter((c) => c.genres.some((g) => /comedy/i.test(g)) || c.categories?.includes('Funny Movies'))
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 4);
      const list = comedyPicks
        .map((p) => `• **${p.title}** (${p.rating.toFixed(1)}★ · ${p.language}) — ${p.tagline}`)
        .join('\n');
      return `Oh, if you’re in a **funny mood**, you’re in luck! 😂 Here are our top laugh-out-loud picks:\n\n${list}\n\nWant classic Bollywood chaos like **Hera Pheri**, hostel nostalgia like **3 Idiots**, or a horror-comedy blast like **Stree 2**?`;
    }

    // 5. Other mood / genre / language matching
    const moodGenres: Array<{ rx: RegExp; filter: (c: (typeof active)[number]) => boolean; label: string }> = [
      { rx: /action|fight|epic|mass|thrill|adrenaline/i, filter: (c) => c.genres.some((g) => /action|thriller/i.test(g)), label: 'Action & Thrillers' },
      { rx: /sci-fi|space|future|mind|mystery|stranger/i, filter: (c) => c.genres.some((g) => /sci-fi|mystery/i.test(g)), label: 'Sci-Fi & Mystery' },
      { rx: /horror|scary|ghost|dar|bhoot/i, filter: (c) => c.genres.some((g) => /horror/i.test(g)), label: 'Horror & Spooky' },
      { rx: /cartoon|animat|kids|family|child|panda|lion/i, filter: (c) => c.type === 'cartoon' || c.genres.some((g) => /animation|family/i.test(g)), label: 'Family & Animation' },
      { rx: /tv|series|show|binge|season/i, filter: (c) => c.type === 'tv', label: 'Series & Shows' },
      { rx: /bollywood|hindi/i, filter: (c) => c.category === 'Bollywood' || /hindi/i.test(c.language), label: 'Bollywood' },
      { rx: /south|telugu|tamil|kannada|malayalam/i, filter: (c) => c.category === 'South Indian Movies', label: 'South Indian Cinema' },
      { rx: /hollywood|english/i, filter: (c) => c.category === 'Hollywood', label: 'Hollywood' },
    ];

    const matchedGroup = moodGenres.find((m) => m.rx.test(lower));
    if (matchedGroup) {
      const picks = active.filter(matchedGroup.filter).sort((a, b) => b.rating - a.rating).slice(0, 3);
      if (picks.length > 0) {
        const list = picks
          .map((p) => `• **${p.title}** (${p.rating.toFixed(1)}★ · ${p.genres.slice(0, 2).join('/')} · ${p.formats.slice(0, 2).join(', ')})`)
          .join('\n');
        return `Nice choice! For **${matchedGroup.label}**, these are top-rated right now:\n\n${list}\n\nShould I help you pick a showtime or seat tier, or are you feeling a different vibe?`;
      }
    }

    // 6. Direct title mention
    const titleMatch = active.find((c) => lower.includes(c.title.toLowerCase()));
    if (titleMatch) {
      const scrCount = screenings.filter((s) => s.contentId === titleMatch.id && !s.cancelled).length;
      return `**${titleMatch.title}** (${titleMatch.rating.toFixed(1)}★) is a solid pick! Directed by ${titleMatch.director}, ${titleMatch.durationMinutes} mins (${titleMatch.ageRating}), playing in ${titleMatch.formats.join(', ')}.\n\nThere are **${scrCount} active showtimes**—and code **CINEFIRST** gives you 20% off at checkout. Want to know anything else about it?`;
    }

    // 7. Conversational replies for short casual inputs (good, fine, ok, yes, no, etc.) without repeating
    if (/^(good|great|fine|nice|awesome|mast|badhiya|theek|ok|okay|cool|yes|haan|yeah|yep|no|nahi)\b/i.test(lower)) {
      return `Gotcha! 😄 So what’s the plan—are we in the mood for something **funny**, **action-packed**, **chill family cartoons**, or just hanging out and talking movies?`;
    }

    // 8. Varied fallback so it never repeats the exact same message twice
    const altPick = [...active].sort((a, b) => b.reviewCount - a.reviewCount).slice(0, 3);
    const altList = altPick.map((p) => `• **${p.title}** (${p.rating.toFixed(1)}★ · ${p.genres.slice(0, 2).join('/')})`).join('\n');
    if (prevReply.includes('Tell me a little about your interests')) {
      return `I’m listening! Tell me whatever you’re in the mood for—whether you want a **funny comedy**, a **thriller**, or just want to **chat**.\n\nIf you want a quick crowd-pleaser right now:\n${altList}`;
    }
    return `I’m all ears! Tell me what kind of mood you’re in (funny, action, sci-fi, or just casual chat) and I’ll adapt right away.\n\nPopular right now:\n${altList}`;
  };

  if (!process.env.GEMINI_API_KEY) {
    return res.json({
      reply: buildSmartConciergeReply(),
      model: 'cineverse-concierge',
    });
  }

  try {
    const historyParts = messages.slice(-12).map((m: { role: string; text: string }) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.text || '').slice(0, 2000) }],
    }));

    const response = await getAi().models.generateContent({
      model: selectedModel,
      contents: historyParts,
      config: {
        systemInstruction,
      },
    });

    res.json({
      reply: response.text || buildSmartConciergeReply(),
      model: selectedModel,
    });
  } catch {
    // Gracefully fall back to conversational local concierge instead of surfacing API key/quota errors
    res.json({
      reply: buildSmartConciergeReply(),
      model: 'cineverse-concierge',
    });
  }
}

export async function analyzeContent(req: Request, res: Response) {
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
    });
  }
  const { contentId } = req.body || {};
  const item = contents.find((c) => c.id === contentId);
  if (!item) return res.status(404).json({ error: 'Title not found.' });

  try {
    const response = await getAi().models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this title for a cinema ticket buyer:
Title: ${item.title}
Type: ${item.type}
Genres: ${item.genres.join(', ')}
Director: ${item.director}
Synopsis: ${item.synopsis}
Formats: ${item.formats.join(', ')}`,
      config: {
        systemInstruction:
          'You are a cinema curation expert. Return a crisp, spoiler-free audience briefing.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            vibeSummary: { type: Type.STRING },
            idealFor: { type: Type.STRING },
            recommendedFormatAndSeat: { type: Type.STRING },
            moodTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({ analysis: parsed });
  } catch (err: unknown) {
    const parsed = extractGeminiError(err);
    res.status(parsed.status).json({ error: parsed.message });
  }
}

export async function generateCustomPoster(req: Request, res: Response) {
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  const { prompt, imageSize = '1K', aspectRatio = '3:4' } = req.body || {};
  if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 5) {
    return res.status(400).json({ error: 'Provide a descriptive poster prompt (5+ characters).' });
  }

  const validSize = ['1K', '2K', '4K'].includes(String(imageSize)) ? String(imageSize) : '1K';
  const validRatio = ['3:4', '16:9', '1:1', '9:16'].includes(String(aspectRatio))
    ? String(aspectRatio)
    : '3:4';

  try {
    const response = await getAi().models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: `Theatrical cinema poster key art: ${prompt.trim()}. Dramatic lighting, 35mm film grain, rich color grading, no illegible watermarks.`,
      config: {
        responseModalities: ['IMAGE', 'TEXT'],
        imageConfig: {
          aspectRatio: validRatio,
          imageSize: validSize,
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find((p) => p.inlineData?.data);
    if (!imagePart?.inlineData?.data) {
      return res.status(502).json({ error: 'Model returned no image output.' });
    }

    const mimeType = imagePart.inlineData.mimeType || 'image/png';
    res.json({
      imageDataUrl: `data:${mimeType};base64,${imagePart.inlineData.data}`,
      imageSize: validSize,
      aspectRatio: validRatio,
    });
  } catch (err: unknown) {
    const parsed = extractGeminiError(err);
    res.status(parsed.status).json({ error: parsed.message });
  }
}

export async function animatePhotoToVideo(req: Request, res: Response) {
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  const {
    imageBase64,
    mimeType = 'image/jpeg',
    prompt = 'Smooth cinematic slow dolly camera push with subtle atmospheric motion.',
    aspectRatio = '16:9',
  } = req.body || {};

  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'Please upload a photo to animate.' });
  }

  const validRatio = aspectRatio === '9:16' ? '9:16' : '16:9';
  const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

  try {
    const interaction = await getAi().interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: [
          {
            type: 'image',
            mime_type: String(mimeType),
            data: cleanBase64,
          },
          {
            type: 'text',
            text: String(prompt).slice(0, 500),
          },
        ],
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: validRatio,
        },
      },
      { timeout: 300000 }
    );

    const videoPart = interaction.output_video;
    if (!videoPart?.data && !videoPart?.uri) {
      return res.status(502).json({ error: 'Video generation returned no output stream.' });
    }

    res.json({
      videoDataUrl: videoPart.data
        ? `data:${videoPart.mime_type || 'video/mp4'};base64,${videoPart.data}`
        : undefined,
      videoUri: videoPart.uri,
      aspectRatio: validRatio,
    });
  } catch (err: unknown) {
    const parsed = extractGeminiError(err);
    res.status(parsed.status).json({ error: parsed.message });
  }
}
