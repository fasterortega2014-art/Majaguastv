export interface InstagramApiRequest {
  query?: Record<string, unknown>;
}

export interface InstagramApiResponse {
  status: (code: number) => InstagramApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

const ALLOWED_INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
  'instagr.am',
  'www.instagr.am',
]);

const INSTAGRAM_MEDIA_REGEX = /\/(reel|reels|p|tv)\/([a-zA-Z0-9_-]{5,30})(?:\/|$|\?)/i;

function isAllowedInstagramUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_INSTAGRAM_HOSTS.has(host)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractCanonicalEmbed(urlObj: URL): { kind: 'reel' | 'p' | 'tv'; shortcode: string; embedUrl: string } | null {
  const match = urlObj.pathname.match(INSTAGRAM_MEDIA_REGEX);
  if (!match || !match[2]) return null;
  const rawKind = match[1].toLowerCase();
  const kind: 'reel' | 'p' | 'tv' = rawKind === 'reels' ? 'reel' : (rawKind as 'reel' | 'p' | 'tv');
  const shortcode = match[2];
  return {
    kind,
    shortcode,
    embedUrl: `https://www.instagram.com/${kind}/${shortcode}/embed/`,
  };
}

/**
 * Safely resolves Instagram /share/... shortlinks (strictly allowlisted to instagram.com / instagr.am)
 * into their canonical /reel/<SHORTCODE>/embed/ or /p/<SHORTCODE>/embed/ iframe URL.
 */
export async function handleInstagramResolve(
  req: InstagramApiRequest,
  res: InstagramApiResponse
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const rawParam = Array.isArray(req.query?.url) ? req.query?.url[0] : req.query?.url;
  const rawUrl = typeof rawParam === 'string' ? rawParam.trim() : '';

  if (!rawUrl || rawUrl.length > 512) {
    res.status(400).json({ ok: false, error: 'Enlace de Instagram inválido.' });
    return;
  }

  let current = isAllowedInstagramUrl(rawUrl);
  if (!current) {
    res.status(400).json({
      ok: false,
      error: 'Solo se permiten enlaces oficiales de instagram.com o instagr.am.',
    });
    return;
  }

  const direct = extractCanonicalEmbed(current);
  if (direct) {
    res.status(200).json({ ok: true, ...direct, canonicalUrl: current.toString() });
    return;
  }

  // Follow up to 4 manual redirects strictly within Instagram's official domains
  try {
    for (let hop = 0; hop < 4; hop += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      try {
        const upstream = await fetch(current.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'es-VE,es;q=0.9,en;q=0.8',
          },
        });

        const location = upstream.headers.get('location');
        if (location && upstream.status >= 300 && upstream.status < 400) {
          const nextCandidate = new URL(location, current.toString());
          const safeNext = isAllowedInstagramUrl(nextCandidate.toString());
          if (!safeNext) {
            break;
          }
          current = safeNext;
          const found = extractCanonicalEmbed(current);
          if (found) {
            res.status(200).json({ ok: true, ...found, canonicalUrl: current.toString() });
            return;
          }
          continue;
        }

        // Check final response HTML for canonical/og:url containing /reel/ or /p/
        const html = (await upstream.text()).slice(0, 120_000);
        const ogMatch =
          html.match(/property=["']og:url["'][^>]+content=["'](https:\/\/www\.instagram\.com\/[^"']+)["']/i) ||
          html.match(/rel=["']canonical["'][^>]+href=["'](https:\/\/www\.instagram\.com\/[^"']+)["']/i);
        if (ogMatch?.[1]) {
          const parsedOg = isAllowedInstagramUrl(ogMatch[1]);
          if (parsedOg) {
            const found = extractCanonicalEmbed(parsedOg);
            if (found) {
              res.status(200).json({ ok: true, ...found, canonicalUrl: parsedOg.toString() });
              return;
            }
          }
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }
  } catch {
    // Fall through to helpful message below
  }

  res.status(200).json({
    ok: false,
    error:
      'No se detectó un Reel o video específico en ese enlace. Abre el video en Instagram, copia el enlace del Reel (/reel/...) o publicación (/p/...) y pégalo aquí.',
  });
}
