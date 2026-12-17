import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI } from '@google/genai';

export interface MinimalApiRequest {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface MinimalApiResponse {
  status(code: number): MinimalApiResponse;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
  send(body: unknown): void;
  end?(chunk?: unknown): void;
}

const MAX_BATCH_ITEMS = 60;
const MAX_ITEM_CHARS = 400;
const MAX_BATCH_CHARS = 12_000;
const MAX_SUBTITLE_BYTES = 1_500_000; // 1.5 MB max external subtitle file
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECT_HOPS = 3;

// Simple in-memory per-IP sliding window rate limiter (60 req / minute)
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 60;

let sharedAiClient: GoogleGenAI | null = null;
let sharedAiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!sharedAiClient || sharedAiKey !== apiKey) {
    sharedAiKey = apiKey;
    sharedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAiClient;
}

function getClientIp(req: MinimalApiRequest): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQ) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 500) {
    // Prune stale buckets to bound memory
    for (const [key, list] of rateBuckets.entries()) {
      if (list.length === 0 || now - list[list.length - 1] >= RATE_WINDOW_MS) {
        rateBuckets.delete(key);
      }
    }
  }
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;

  // Handle IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1)
  if (clean.startsWith('::ffff:')) {
    const v4 = clean.slice('::ffff:'.length);
    if (net.isIPv4(v4)) {
      return isPrivateOrReservedIp(v4);
    }
  }

  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA fc00::/7
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (clean.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

async function assertSafeExternalSubtitleUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('La URL del subtítulo no es válida.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Solo se permiten enlaces de subtítulos con http:// o https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL de subtítulo no permitida.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Destino no permitido para subtítulos.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Dirección IP no permitida para subtítulos.');
    }
    return parsed;
  }

  // Resolve DNS records before fetching to guard against internal hostnames & DNS rebinding
  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('No se pudo resolver el servidor del archivo de subtítulos.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Dirección de red no permitida para subtítulos.');
    }
  }

  return parsed;
}

function decodeSubtitleBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export async function handleSubtitleFetch(
  req: MinimalApiRequest,
  res: MinimalApiResponse
): Promise<void> {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Método no permitido.' });
    return;
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    res.status(429).json({ error: 'Demasiadas solicitudes. Intenta en unos segundos.' });
    return;
  }

  const rawParam = req.query?.url;
  const rawUrl = Array.isArray(rawParam) ? String(rawParam[0] || '') : String(rawParam || '');
  if (!rawUrl || rawUrl.length > 512) {
    res.status(400).json({ error: 'Falta la URL del archivo de subtítulos.' });
    return;
  }

  try {
    let currentUrl = await assertSafeExternalSubtitleUrl(rawUrl.trim());
    let upstream: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        upstream = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'text/vtt, text/plain, application/x-subrip, */*;q=0.5',
            'User-Agent': 'MajaguasTV-SubtitleLoader/1.0',
          },
        });
      } finally {
        clearTimeout(timeout);
      }

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location || hop === MAX_REDIRECT_HOPS) {
          throw new Error('Demasiadas redirecciones al descargar el subtítulo.');
        }
        const nextResolved = new URL(location, currentUrl).toString();
        currentUrl = await assertSafeExternalSubtitleUrl(nextResolved);
        continue;
      }
      break;
    }

    if (!upstream || !upstream.ok) {
      res.status(502).json({ error: 'No se pudo descargar el archivo de subtítulos remoto.' });
      return;
    }

    const declaredLength = Number(upstream.headers.get('content-length') || 0);
    if (declaredLength > MAX_SUBTITLE_BYTES) {
      res.status(413).json({ error: 'El archivo de subtítulos excede el tamaño máximo permitido (1.5 MB).' });
      return;
    }

    const reader = upstream.body?.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_SUBTITLE_BYTES) {
            await reader.cancel().catch(() => {});
            res.status(413).json({ error: 'El archivo de subtítulos excede el límite de 1.5 MB.' });
            return;
          }
          chunks.push(value);
        }
      }
    } else {
      const buf = new Uint8Array(await upstream.arrayBuffer());
      if (buf.byteLength > MAX_SUBTITLE_BYTES) {
        res.status(413).json({ error: 'El archivo de subtítulos excede el límite de 1.5 MB.' });
        return;
      }
      chunks.push(buf);
      totalBytes = buf.byteLength;
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }

    const text = decodeSubtitleBytes(merged);
    const trimmedStart = text.trimStart().slice(0, 120).toLowerCase();
    if (trimmedStart.startsWith('<!doctype html') || trimmedStart.startsWith('<html')) {
      res.status(422).json({
        error: 'El enlace devolvió una página web HTML y no un archivo .SRT o .VTT válido.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).send(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error al cargar el archivo de subtítulos.';
    res.status(400).json({ error: message });
  }
}

export async function handleSubtitleTranslate(
  req: MinimalApiRequest,
  res: MinimalApiResponse
): Promise<void> {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido.' });
    return;
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    res.status(429).json({ error: 'Límite temporal alcanzado. Espera unos segundos e intenta de nuevo.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'El servicio de traducción automática al español no está disponible en este momento.',
    });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const rawTexts = body.texts;
  if (!Array.isArray(rawTexts) || rawTexts.length === 0 || rawTexts.length > MAX_BATCH_ITEMS) {
    res.status(400).json({
      error: `Envía entre 1 y ${MAX_BATCH_ITEMS} líneas de subtítulos para traducir.`,
    });
    return;
  }

  const texts: string[] = [];
  let totalChars = 0;
  for (const item of rawTexts) {
    if (typeof item !== 'string') {
      res.status(400).json({ error: 'Todas las líneas de subtítulos deben ser texto.' });
      return;
    }
    const clean = item.trim().slice(0, MAX_ITEM_CHARS);
    totalChars += clean.length;
    texts.push(clean);
  }

  if (totalChars === 0 || totalChars > MAX_BATCH_CHARS) {
    res.status(400).json({ error: 'El bloque de subtítulos está vacío o excede el límite permitido.' });
    return;
  }

  const sourceLanguage =
    typeof body.sourceLanguage === 'string' ? body.sourceLanguage.trim().slice(0, 32) : 'auto';
  const movieTitle =
    typeof body.movieTitle === 'string' ? body.movieTitle.trim().slice(0, 80) : '';

  const systemInstruction = [
    'You are a professional Latin American Spanish (español latino neutro) movie subtitle translator.',
    'Translate every subtitle cue in the provided JSON array into natural, idiomatic, easy-to-read Latin American Spanish suitable for Smart TV screens.',
    'STRICT RULES:',
    '1. Return ONLY a JSON object with a "translations" array of the EXACT SAME LENGTH and ORDER as the input array.',
    '2. Preserve internal line breaks (\\n) and speaker dashes (- ) when present.',
    '3. Keep translations concise and natural for spoken cinema dialogue.',
    '4. If a line is already in Spanish, a proper name, or a sound effect like [music], keep or naturally adapt it to Spanish (e.g., [música]).',
    '5. Never merge, skip, or reorder entries.',
  ].join('\n');

  const promptPayload = JSON.stringify({
    movieTitle: movieTitle || undefined,
    sourceLanguage,
    lines: texts,
  });

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: systemInstruction,
        input: `Translate the "lines" array into natural Latin American Spanish:\n${promptPayload}`,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              translations: {
                type: 'array',
                items: { type: 'string' },
                description: 'Translated Spanish subtitle lines matching the input array length 1:1.',
              },
            },
            required: ['translations'],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim() || '';
      if (!rawOutput) {
        throw new Error('Respuesta vacía del servicio de traducción.');
      }

      const parsed = JSON.parse(rawOutput) as { translations?: unknown };
      if (!Array.isArray(parsed.translations)) {
        throw new Error('Formato de traducción inválido.');
      }
      const translatedList: unknown[] = parsed.translations;

      const translations = texts.map((orig, idx) => {
        const translated = translatedList[idx];
        return typeof translated === 'string' && translated.trim().length > 0
          ? translated.trim().slice(0, MAX_ITEM_CHARS + 120)
          : orig;
      });

      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ translations });
      return;
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Se alcanzó el límite temporal de traducciones. Intenta nuevamente en un momento.',
        });
        return;
      }
      if (errMsg.includes('403') || errMsg.includes('PERMISSION_DENIED') || errMsg.includes('API_KEY_INVALID')) {
        res.status(503).json({
          error: 'Verifica la clave GEMINI_API_KEY en Settings > Secrets para activar la traducción automática.',
        });
        return;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  console.error('Subtitle translation error:', lastError);
  res.status(502).json({
    error: 'No se pudo completar la traducción al español. Intenta de nuevo en unos segundos.',
  });
}
