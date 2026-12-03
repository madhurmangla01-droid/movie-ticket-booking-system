import dotenv from 'dotenv';
dotenv.config();
if (!process.env.GEMINI_API_KEY) {
  dotenv.config({ path: '.env.example', override: false });
}
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  apiCacheControl,
  contentTypeGuard,
  csrfOriginGuard,
  globalApiRateLimiter,
  honeypotGuard,
  httpMethodGuard,
  httpParameterPollutionGuard,
  injectionPatternGuard,
  inputAndPrototypeSanitizer,
  jsonBombGuard,
  maintenanceModeGuard,
  pathTraversalAndNullByteGuard,
  requestCorrelationId,
  scannerUserAgentGuard,
  secureErrorHandler,
  securityHeaders,
  urlAndHeaderLimitGuard,
} from './server/middleware/security.ts';
import { apiRouter } from './server/routes/api.ts';
import { startScheduledJobs } from './server/services/cronService.ts';
import { initSocketIO } from './server/socket/index.ts';

async function bootstrap() {
  const app = express();
  const httpServer = http.createServer(app);

  // Security Layers: remove server fingerprint, request IDs, headers, method & scanner guards
  app.disable('x-powered-by');
  app.use(requestCorrelationId);
  app.use(securityHeaders);
  app.use(httpMethodGuard);
  app.use(urlAndHeaderLimitGuard);
  app.use(honeypotGuard);
  app.use(scannerUserAgentGuard);
  app.use(pathTraversalAndNullByteGuard);

  // Support large base64 photo uploads for Gemini Omni photo-to-video animation
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // API Security Layers: cache-control, rate limiting, CSRF origin, content-type, JSON bomb, injection, HPP, XSS/prototype sanitization, maintenance gate
  app.use('/api', apiCacheControl);
  app.use('/api', globalApiRateLimiter);
  app.use('/api', csrfOriginGuard);
  app.use('/api', contentTypeGuard);
  app.use('/api', jsonBombGuard);
  app.use('/api', injectionPatternGuard);
  app.use('/api', httpParameterPollutionGuard);
  app.use('/api', inputAndPrototypeSanitizer);
  app.use('/api', maintenanceModeGuard);

  // Mount REST API
  app.use('/api', apiRouter);
  app.use('/api', secureErrorHandler);

  // Initialize Socket.IO & automated reminder/hold-expiry cron jobs
  initSocketIO(httpServer);
  startScheduledJobs();

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`CineVerse server running on http://localhost:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start CineVerse server:', err);
  process.exit(1);
});
