import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  handleTikTokLiveRequest,
  handleTikTokStreamProxy,
} from './server/tiktokResolver.ts';
import {
  handleSubtitleFetch,
  handleSubtitleTranslate,
} from './server/subtitleService.ts';
import { handleGoogleDriveStream } from './server/gdriveService.ts';
import { handleApkDownload } from './server/apkDownloadService.ts';
import { handleHlsStreamProxy } from './server/hlsProxyService.ts';
import {
  handlePlutoResolve,
  handlePlutoStream,
} from './server/plutoService.ts';
import { handleFootballResolve } from './server/footballEmbedService.ts';
import { handleInstagramResolve } from './server/instagramService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // TikTok Live HLS extractor & strict-allowlist HLS segment relay
  app.get('/api/tiktok-live', async (req, res) => {
    await handleTikTokLiveRequest(req, res);
  });

  app.get('/api/tiktok-stream', async (req, res) => {
    await handleTikTokStreamProxy(req, res);
  });

  // Authenticated, channel-bound HLS relay for HTTP IPTV channels & CORS-restricted streams
  app.get('/api/hls-proxy', async (req, res) => {
    await handleHlsStreamProxy(req, res);
  });

  // Authenticated Pluto TV catalog/link resolver & HLS manifest relay (VOD movies & Live channels)
  app.get('/api/pluto-resolve', async (req, res) => {
    await handlePlutoResolve(req, res);
  });

  app.get('/api/pluto-stream', async (req, res) => {
    await handlePlutoStream(req, res);
  });

  // Authenticated live football embed unwrapper & direct HLS extractor (Pelota Libre -> native TV sound controls)
  app.get('/api/football-resolve', async (req, res) => {
    await handleFootballResolve(req, res);
  });

  // Safe Instagram /share/... shortlink resolver for Reels & Posts embeds
  app.get('/api/instagram-resolve', async (req, res) => {
    await handleInstagramResolve(req, res);
  });

  // Spanish VOD subtitle proxy (SSRF-safe) & automatic Spanish translation
  app.get('/api/subtitle-fetch', async (req, res) => {
    await handleSubtitleFetch(req, res);
  });

  app.post('/api/translate-subtitles', async (req, res) => {
    await handleSubtitleTranslate(req, res);
  });

  // Direct ranged streaming relay for public Google Drive VOD movies (strict fileId allowlist)
  app.get('/api/gdrive-stream', async (req, res) => {
    await handleGoogleDriveStream(req, res);
  });
  app.head('/api/gdrive-stream', async (req, res) => {
    await handleGoogleDriveStream(req, res);
  });

  // Permanent short APK download redirect for Smart TV Downloader (AFTVnews)
  app.get(['/api/apk-download', '/apk', '/descargar'], async (req, res) => {
    await handleApkDownload(req, res);
  });
  app.head(['/api/apk-download', '/apk', '/descargar'], async (req, res) => {
    await handleApkDownload(req, res);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('version.json') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );

    const indexHtml = path.resolve(distDir, 'index.html');
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MAJAGUAS.NET16 TV server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
