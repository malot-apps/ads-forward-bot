import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { checkpointDatabase, getStorageInfo, getSystemSettings, initDatabase } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { startPersistentScheduler, stopPersistentScheduler } from './server/scheduler.ts';
import { startTelegramBotPolling } from './server/telegram.ts';

function isAllowedCorsOrigin(origin: string, reqPath: string): boolean {
  if (!origin) return false;
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.includes('*') || configured.includes(origin)) {
    return true;
  }

  try {
    const parsedOrigin = new URL(origin);
    if (process.env.APP_URL) {
      if (new URL(process.env.APP_URL).origin === parsedOrigin.origin) return true;
    }
    const settings = getSystemSettings();
    const savedMiniAppUrl = String(settings?.miniapp_url || '').trim();
    if (savedMiniAppUrl) {
      if (new URL(savedMiniAppUrl).origin === parsedOrigin.origin) return true;
    }
    // Allow Vercel-hosted Mini App frontends to reach HMAC-authenticated /api/miniapp/* endpoints
    if (
      reqPath.startsWith('/api/miniapp/') &&
      parsedOrigin.protocol === 'https:' &&
      parsedOrigin.hostname.endsWith('.vercel.app')
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

async function bootstrap() {
  initDatabase();
  startPersistentScheduler();
  startTelegramBotPolling();

  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Safe CORS support when Mini App frontend is deployed separately (e.g. Vercel)
  app.use('/api', (req, res, next) => {
    const origin = String(req.headers.origin || '');
    const fullPath = req.originalUrl.split('?')[0];
    if (origin && isAllowedCorsOrigin(origin, fullPath)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-CSRF-Token, X-Telegram-Init-Data, X-Miniapp-Preview-Token, X-Miniapp-Start-Param'
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.use(express.json({ limit: '8mb' }));
  app.use('/api', createApiRouter());

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  const storage = getStorageInfo();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `TelePulse Automation Platform listening on http://0.0.0.0:${PORT} (DATA_DIR=${storage.data_dir}, source=${storage.source}${storage.migrated_from_legacy ? ', migrated_legacy_db=true' : ''})`
    );
  });

  const shutdown = () => {
    stopPersistentScheduler();
    checkpointDatabase();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start TelePulse server:', err);
  process.exit(1);
});
