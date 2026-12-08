// Allow self-signed or unauthorized certificates for scrapers
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

import 'dotenv/config';
import express from 'express';
import cloudscraper from 'cloudscraper';
import * as cheerio from 'cheerio';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { mockManhuas } from './src/data';
import {
  getArabicManhwaDiscordStatus,
  rememberAppBaseUrl,
  startDiscordArabicManhwaWorker,
  syncArabicManhwaToDiscord,
} from './server/discordArabicManhwa';
import {
  applyPublicCors,
  createPublicApiRouter,
  registerAuthBridgeAndApiAlias,
} from './server/publicApi';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json';
import iconv from 'iconv-lite';
import { Readable } from 'stream';
import { GoogleGenAI } from '@google/genai';
import { webcrypto } from 'crypto';
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';

// Add Stealth plugin to puppeteer
puppeteer.use(StealthPlugin());

// Sanitize and deduplicate cookies to prevent HeadersOverflowError in undici / fetch
function sanitizeCookie(cookieStr?: string): string {
  if (!cookieStr) return '';
  const map: Record<string, string> = {};
  cookieStr.split(';').forEach(part => {
    const eq = part.indexOf('=');
    if (eq !== -1) {
      const k = part.substring(0, eq).trim();
      const v = part.substring(eq + 1).trim();
      if (k) map[k] = v;
    }
  });
  const entries = Object.entries(map).slice(0, 50);
  const result = entries.map(([k, v]) => `${k}=${v}`).join('; ');
  return result.length > 4096 ? result.substring(0, 4096) : result;
}

let cachedGalaxyCookies = '';
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

// Mutex/Throttle queue for rate-sensitive sites like Galaxy Novels to prevent Cloudflare 1015 (Rate Limited)
let lastGalaxyRequestTime = 0;
async function throttleGalaxyRequest() {
  const minInterval = 350; // 350ms between requests
  const now = Date.now();
  const diff = now - lastGalaxyRequestTime;
  if (diff < minInterval) {
    await new Promise(r => setTimeout(r, minInterval - diff));
  }
  lastGalaxyRequestTime = Date.now();
}

// Cloudflare / WAF detection helpers & short-term hard-block skip cache (bypassed whenever user supplies a cookie)
function isCloudflareHardBlock(body?: string): boolean {
  if (!body) return false;
  return (
    body.includes('Attention Required! | Cloudflare') ||
    body.includes('Sorry, you have been blocked') ||
    body.includes('cf-error-details') ||
    body.includes('Error 1020') ||
    body.includes('Error 1015')
  );
}

function isCloudflareChallenge(body?: string): boolean {
  if (!body) return false;
  return (
    body.includes('<title>Just a moment...</title>') ||
    body.includes('Enable JavaScript and cookies to continue') ||
    body.includes('cf_chl_opt') ||
    body.includes('Security Check Required')
  );
}

function isCloudflareResponse(body?: string): boolean {
  return isCloudflareHardBlock(body) || isCloudflareChallenge(body);
}

function formatProxyErrorNote(err: any): string {
  const status = err?.statusCode || err?.status || '';
  const msg = typeof err?.message === 'string' ? err.message : String(err || '');
  if (msg.includes('<!DOCTYPE') || msg.includes('<html') || isCloudflareResponse(msg)) {
    return status ? `HTTP ${status} (Cloudflare/WAF protected)` : 'Cloudflare/WAF protected response';
  }
  return msg.slice(0, 180);
}

const wafBlockedHosts = new Map<string, number>();

function isHostWafBlocked(host: string): boolean {
  const exp = wafBlockedHosts.get(host);
  if (!exp) return false;
  if (Date.now() > exp) {
    wafBlockedHosts.delete(host);
    return false;
  }
  return true;
}

function markHostWafBlocked(host: string, ttlMs = 1000 * 60 * 5): void {
  if (host) wafBlockedHosts.set(host, Date.now() + ttlMs);
}

// In-memory cache for proxy requests (HTML chapters, text, etc.) to optimize speed and eliminate redundant network hits
interface ProxyCacheEntry {
  body: string | Buffer;
  contentType: string;
  expires: number;
}
const proxyMemoryCache = new Map<string, ProxyCacheEntry>();

function getFromProxyCache(url: string): ProxyCacheEntry | undefined {
  const entry = proxyMemoryCache.get(url);
  if (!entry) return undefined;
  if (Date.now() > entry.expires) {
    proxyMemoryCache.delete(url);
    return undefined;
  }
  return entry;
}

function setInProxyCache(url: string, body: string | Buffer, contentType: string, ttlMs = 1000 * 60 * 15): void {
  if (typeof body === 'string' && isCloudflareResponse(body)) {
    return;
  }
  if (proxyMemoryCache.size > 800) {
    const firstKey = proxyMemoryCache.keys().next().value;
    if (firstKey) proxyMemoryCache.delete(firstKey);
  }
  proxyMemoryCache.set(url, {
    body,
    contentType,
    expires: Date.now() + ttlMs
  });
}

// Concurrency queue to prevent spawning too many headless browsers at once
let activePuppeteerCount = 0;
const MAX_PUPPETEER_CONCURRENCY = 2;
const puppeteerQueue: (() => void)[] = [];

function acquirePuppeteerSlot(): Promise<void> {
  if (activePuppeteerCount < MAX_PUPPETEER_CONCURRENCY) {
    activePuppeteerCount++;
    return Promise.resolve();
  }
  return new Promise<void>(resolve => {
    puppeteerQueue.push(() => {
      activePuppeteerCount++;
      resolve();
    });
  });
}

function releasePuppeteerSlot(): void {
  activePuppeteerCount--;
  if (puppeteerQueue.length > 0) {
    const next = puppeteerQueue.shift();
    if (next) next();
  }
}

/**
 * Fallback scraping function using headless browser to bypass aggressive Cloudflare JS challenges.
 */
async function fetchWithPuppeteer(url: string): Promise<string> {
  await acquirePuppeteerSlot();
  let browser: any = null;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox', 
        '--disable-setuid-sandbox', 
        '--disable-blink-features=AutomationControlled',
        '--window-size=1920,1080',
        '--disable-web-security'
      ],
      ignoreDefaultArgs: ['--enable-automation']
    });
    
    const page = await browser.newPage();
    
    // Use desktop Chrome User-Agent matching standard modern browser to prevent Cloudflare anomalous bot detection
    const DESKTOP_CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
    await page.setUserAgent(DESKTOP_CHROME_UA);
    await page.setViewport({ width: 1280, height: 800, isMobile: false, hasTouch: false });
    
    // Inject evasion helpers
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en', 'ar'],
      });
      // @ts-ignore
      window.chrome = { runtime: {} };
    });

    console.log(`[Puppeteer] Navigating to: ${url}`);
    
    // Navigate with domcontentloaded to avoid getting hung on Cloudflare polling requests
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
    } catch (navErr: any) {
      console.log(`[Puppeteer] Initial navigation completed or timeout reached, proceeding to check content.`);
    }
    
    // Check and wait for Cloudflare challenge resolution
    try {
      for (let i = 0; i < 15; i++) {
        const title = await page.title().catch(() => '');
        const content = await page.content().catch(() => '');

        // Hard WAF IP blocks ("Attention Required! | Cloudflare") cannot be solved via JS click
        if (title.includes('Attention Required') || isCloudflareHardBlock(content)) {
          break;
        }
        
        if (title && 
            !title.includes('Just a moment') && 
            !content.includes('Enable JavaScript and cookies to continue')) {
          break; // Passed
        }
        
        // Check for Cloudflare checkbox / Turnstile iframe
        try {
          const cfIframe = await page.$('iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile"], iframe[title*="Cloudflare"]');
          if (cfIframe) {
            const box = await cfIframe.boundingBox();
            if (box) {
              await page.mouse.click(box.x + 28, box.y + box.height / 2);
            }
          }
          
          const frames = page.frames();
          for (const frame of frames) {
            const checkbox = await frame.$('input[type="checkbox"], .ctp-checkbox-label, #challenge-stage, .mark');
            if (checkbox) {
              const box = await checkbox.boundingBox();
              if (box) {
                await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
              }
            }
          }
        } catch (clickErr) {}
        
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (e) {
      // Graceful timeout
    }

    // Save clearance cookies for subsequent cloudscraper requests
    try {
      const cookies = await page.cookies();
      if (cookies && cookies.length > 0) {
        cachedGalaxyCookies = cookies.map((c: any) => `${c.name}=${c.value}`).join('; ');
      }
    } catch (e) {}

    // Wait for actual novel/chapter content if this is an HTML page
    if (!url.includes('wp-json')) {
      try {
        await page.waitForSelector("div.entry-content, div.chapter-content, #chapter-container, .chr-c, .wor-reader-content, article, .wor-novel-hero", { timeout: 8000 });
      } catch (selErr) {
        // Proceed with current DOM
      }
    }

    // Handle JSON responses manually if Cloudflare blocked the initial API call
    if (url.includes('wp-json')) {
      const text = await page.evaluate(() => {
        const pre = document.querySelector('pre');
        if (pre && pre.innerText) return pre.innerText;
        return document.body.innerText;
      }).catch(() => '');
      return text;
    }

    const html = await page.content().catch(() => '');
    return html;
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (e) {}
    }
    releasePuppeteerSlot();
  }
}

// Initialize Firebase Admin with correct projectId
if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId
  });
}
const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
const db = firestoreDatabaseId ? getFirestore(firestoreDatabaseId) : getFirestore();

// Initialize GoogleGenAI client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Caching for dynamic sitemap generator
let sitemapSlugsCache: string[] = [];
let lastSitemapFetchTime = 0;
const SITEMAP_CACHE_TTL = 1800000; // 30 minutes

const FALLBACK_SLUGS = [
  'tears-on-a-withered-flower',
  'love-junkie',
  'my-disciples-are-all-villains',
  'childhood-friend-complex',
  'vengeance-named-love',
  'beyond-the-walls-of-the-dukes-mansion',
  'full-time-sword-cultivator',
  'ex-husband-demands-reunion',
  'almighty-daughter-runs-the-world-2',
  'i-am-the-fated-villain',
  'my-secret-cupid',
  'perfect-seniors-hide',
  'imperfect-cinderella-story',
  'to-the-one-without-virtue',
  'zomgan',
  'unbeknownst-to-me-i-am-secretly-dating-the-emperor',
  'the-apocalypse-needs-a-pro',
  'marriage-situation'
];

async function fetchSitemapSlugs(): Promise<string[]> {
  const targetUrl = 'https://mangatuk.com/sitemaps/series/0';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9',
    'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
    'Referer': 'https://www.google.com/'
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout
    const res = await fetch(targetUrl, { headers, signal: controller.signal });
    clearTimeout(timeout);

    if (res.ok) {
      const xml = await res.text();
      const slugs = new Set<string>();
      const matches = xml.matchAll(/https:\/\/mangatuk\.com\/series\/([^\s<"'/]+)/g);
      for (const match of matches) {
        const slug = match[1].trim();
        if (slug && !slug.includes('/') && slug !== 'series') {
          slugs.add(slug);
        }
      }
      const list = Array.from(slugs);
      if (list.length > 0) {
        return list;
      }
    }
  } catch (e) {
    console.warn('[Sitemap Dynamic Fetch] Failed:', e);
  }
  return [];
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Public Headless API Gateway (/api, /api/v1/*) & Hosted Google Login Bridge (/auth/popup)
  registerAuthBridgeAndApiAlias(app);
  app.use('/api/v1', createPublicApiRouter());

  // Allow cross-origin access to public media/proxy/embed endpoints for external sites consuming this API
  app.use(
    [
      '/api/proxy',
      '/api/anime',
      '/api/movies',
      '/api/wtrlab',
      '/api/galaxynovels',
      '/api/lightnovelpub',
      '/api/games',
    ],
    (req, res, next) => {
      if (applyPublicCors(req, res)) return;
      next();
    }
  );

  // Middleware for Auth
  async function authenticate(req: express.Request, res: express.Response, next: express.NextFunction) {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Unauthorized' });

    try {
      const decodedToken = await getAuth().verifyIdToken(token);
      (req as any).user = { id: decodedToken.uid };
      next();
    } catch (error) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  // XP route
  app.post('/api/xp/add', authenticate, async (req, res) => {
    const user = (req as any).user;
    const { amount } = req.body;
    
    // XP Logic
    const userRef = db.collection('users').doc(user.id);
    await userRef.set({ xp: FieldValue.increment(amount) }, { merge: true });
    
    res.json({ success: true });
  });

  // Comments route
  app.post('/api/comments', authenticate, async (req, res) => {
    const user = (req as any).user;
    const { manhuaId, content } = req.body;
    
    await db.collection('comments').add({
      manhuaId,
      userId: user.id,
      content,
      createdAt: FieldValue.serverTimestamp()
    });
    
    // Award XP for comment
    await db.collection('users').doc(user.id).set({ xp: FieldValue.increment(3) }, { merge: true });
    
    res.json({ success: true });
  });

  // CORS-bypassing proxy for dynamic scraper sources
  // Resolve direct download link for games
  app.get('/api/games/resolve-download', async (req, res) => {
    const targetUrl = req.query.url as string;
    if (!targetUrl) return res.status(400).json({ error: 'URL is required' });
    
    try {
      const response = await fetch(targetUrl, {
        method: 'HEAD',
        redirect: 'manual', // Don't follow redirects automatically
        headers: {
          'Referer': 'https://www.wifi4games.com/', // Important for wifi4games to give the real download link
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        }
      });
      
      // If it's a redirect, get the Location header
      if (response.status >= 300 && response.status < 400) {
        let location = response.headers.get('location');
        if (location) {
          // If the location is relative, resolve it against the targetUrl
          if (location.startsWith('/')) {
            const parsed = new URL(targetUrl);
            location = `${parsed.protocol}//${parsed.host}${location}`;
          }
          return res.json({ url: location });
        }
      }
      
      // Fallback to original url
      return res.json({ url: targetUrl });
    } catch (e) {
      console.error('[Resolve Download] Error:', e);
      return res.status(500).json({ error: 'Failed to resolve download link' });
    }
  });

  // Proxy the download stream to bypass referer restrictions
  app.get('/api/games/download-stream', async (req, res) => {
    const targetUrl = req.query.url as string;
    if (!targetUrl) return res.status(400).send('URL is required');

    try {
      const reqHeaders: Record<string, string> = {
        'Referer': 'https://www.wifi4games.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      };

      if (req.headers.range) {
        reqHeaders['Range'] = req.headers.range as string;
      }

      const response = await fetch(targetUrl, {
        headers: reqHeaders,
      });

      if (!response.ok && response.status !== 206) {
        console.error(`[Download Stream] Target returned ${response.status} ${response.statusText}`);
        return res.status(response.status).send(`Failed to fetch file: ${response.statusText}`);
      }

      res.status(response.status);

      // Transfer essential headers (filtering out invalid ones)
      response.headers.forEach((value, key) => {
        const lowerKey = key.toLowerCase();
        if (['transfer-encoding', 'connection', 'content-encoding', 'content-disposition', 'content-type'].includes(lowerKey)) return;
        res.setHeader(key, value);
      });

      res.setHeader('Content-Type', 'application/octet-stream');

      // Sanitize filename to avoid header encoding issues in proxies/browsers
      const urlParts = targetUrl.split('/');
      let rawFilename = 'game.rar';
      try {
        rawFilename = decodeURIComponent(urlParts[urlParts.length - 1] || 'game.rar');
      } catch {
        rawFilename = urlParts[urlParts.length - 1] || 'game.rar';
      }

      const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
      const encodedFilename = encodeURIComponent(rawFilename);

      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodedFilename}`
      );

      // Stream the response body
      if (response.body) {
        Readable.fromWeb(response.body as any).pipe(res);
      } else {
        res.end();
      }

    } catch (e) {
      console.error('[Download Stream] Error:', e);
      if (!res.headersSent) {
        res.status(500).send('Download stream failed');
      } else {
        res.end();
      }
    }
  });

  async function decryptWtrPayload(e: string): Promise<any> {
    if (!e) return e;
    let isArray = false;
    let r = e;
    if (e.startsWith("arr:")) {
      isArray = true;
      r = e.substring(4);
    } else if (e.startsWith("str:")) {
      r = e.substring(4);
    }
    const parts = r.split(":");
    if (parts.length !== 3) return e;
    const [s, n, a] = parts;
    const iv = Uint8Array.from(Buffer.from(s, 'base64'));
    const tag = Uint8Array.from(Buffer.from(n, 'base64'));
    const data = Uint8Array.from(Buffer.from(a, 'base64'));
    const combined = new Uint8Array(data.length + tag.length);
    combined.set(data);
    combined.set(tag, data.length);

    const keyBytes = new TextEncoder().encode("IJAFUUxjM25hyzL2AZrn0wl7cESED6Ru".slice(0, 32));
    const subtle = webcrypto.subtle;
    const key = await subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
    const decrypted = await subtle.decrypt({ name: "AES-GCM", iv: iv }, key, combined);
    const decoded = new TextDecoder().decode(decrypted);
    if (isArray) {
      try {
        return JSON.parse(decoded);
      } catch {
        return decoded;
      }
    }
    return decoded;
  }

  // Helper to translate batch of text/paragraphs from Chinese or other languages to Arabic or target language
  async function translateParagraphs(paragraphs: string[], targetLang: string = 'en'): Promise<string[]> {
    if (!paragraphs || paragraphs.length === 0) return paragraphs;
    
    // Group paragraphs into chunks of ~1200 chars to minimize network calls
    const chunks: { startIndex: number; endIndex: number; text: string }[] = [];
    let currentChunk = '';
    let startIdx = 0;

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      if ((currentChunk + '\n===\n' + p).length > 1200 && currentChunk.length > 0) {
        chunks.push({ startIndex: startIdx, endIndex: i - 1, text: currentChunk });
        currentChunk = p;
        startIdx = i;
      } else {
        currentChunk = currentChunk ? currentChunk + '\n===\n' + p : p;
      }
    }
    if (currentChunk) {
      chunks.push({ startIndex: startIdx, endIndex: paragraphs.length - 1, text: currentChunk });
    }

    const translatedParagraphs = [...paragraphs];

    await Promise.all(chunks.map(async (chunk) => {
      try {
        let fullTranslated = '';
        // 1. Try clients5.google.com (reliable, no 429)
        try {
          const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${targetLang}&q=${encodeURIComponent(chunk.text)}`;
          const cRes = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36' }
          });
          if (cRes.ok) {
            const cData = await cRes.json();
            if (Array.isArray(cData)) {
              if (Array.isArray(cData[0])) {
                fullTranslated = cData[0][0] || '';
              } else if (typeof cData[0] === 'string') {
                fullTranslated = cData[0] || '';
              }
            } else if (typeof cData === 'string') {
              fullTranslated = cData;
            }
          }
        } catch (_) {}

        // 2. Fallback to translate.googleapis.com
        if (!fullTranslated) {
          try {
            const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t`;
            const gRes = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ q: chunk.text })
            });
            if (gRes.ok) {
              const gData = await gRes.json();
              if (Array.isArray(gData[0])) {
                fullTranslated = gData[0].map((item: any) => item[0]).join('');
              }
            }
          } catch (_) {}
        }

        if (fullTranslated) {
          const splitParts = fullTranslated.split(/\n*===\n*/).map((s: string) => s.trim());
          const expectedCount = chunk.endIndex - chunk.startIndex + 1;
          if (splitParts.length === expectedCount) {
            for (let k = 0; k < splitParts.length; k++) {
              translatedParagraphs[chunk.startIndex + k] = splitParts[k];
            }
          } else {
            for (let k = chunk.startIndex; k <= chunk.endIndex; k++) {
              const offset = k - chunk.startIndex;
              if (splitParts[offset]) {
                translatedParagraphs[k] = splitParts[offset];
              }
            }
          }
        }
      } catch (trErr) {
        console.warn('[Auto-Translate Chunk] Error:', trErr);
      }
    }));

    return translatedParagraphs;
  }

  // Convert *.wtr-lab.com or mirror domains to Google Translate *.translate.goog GET proxy URL
  function toTranslateGoogUrl(originalUrl: string, sl: string = 'zh-CN', tl: string = 'en'): string {
    const parsed = new URL(originalUrl);
    const googHost = parsed.hostname
      .replace(/-/g, '--')
      .replace(/\./g, '-') + '.translate.goog';
    const proxied = new URL(parsed.toString());
    proxied.hostname = googHost;
    proxied.protocol = 'https:';
    if (!proxied.searchParams.has('_x_tr_sl')) proxied.searchParams.set('_x_tr_sl', sl);
    if (!proxied.searchParams.has('_x_tr_tl')) proxied.searchParams.set('_x_tr_tl', tl);
    if (!proxied.searchParams.has('_x_tr_pto')) proxied.searchParams.set('_x_tr_pto', 'wapp');
    return proxied.toString();
  }

  function parseChineseChapterOrder(text: string): number | null {
    if (!text) return null;
    const digitMatch = text.match(/(?:第|chapter\s*)\s*(\d+)/i);
    if (digitMatch) return parseInt(digitMatch[1], 10);

    const cnMatch = text.match(/第([零〇一二两三四五六七八九十百千万]+)章/);
    if (!cnMatch) return null;
    const str = cnMatch[1];
    const digits: Record<string, number> = {
      '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3,
      '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9
    };
    const units: Record<string, number> = { '十': 10, '百': 100, '千': 1000, '万': 10000 };
    let total = 0;
    let current = 0;
    for (const ch of str) {
      if (ch in digits) {
        current = digits[ch];
      } else if (ch in units) {
        const unit = units[ch];
        if (current === 0 && unit === 10 && total === 0) current = 1;
        total += current * unit;
        current = 0;
      }
    }
    total += current;
    return total > 0 ? total : null;
  }

  interface WtrMirrorEntry {
    expires: number;
    engTitle?: string;
    rawTitle?: string;
    biqugeBookId?: string;
    biqugeChapters?: Map<number, string>;
    uukanshuBookId?: string;
    uukanshuChapters?: Map<number, string>;
    freewebnovelSlug?: string;
  }
  const wtrMirrorCache = new Map<string, WtrMirrorEntry>();

  function cleanWtrTitleServer(title: string): string {
    if (!title) return '';
    return title.replace(/%\{([^|]+)\|[^}]+\}/g, '$1').trim();
  }

  function normalizeCjkTitle(t: string): string {
    return t
      .replace(/[《》「」『』【】()（）\[\],，.。:：!！?？\s\-_]/g, '')
      .toLowerCase();
  }

  async function fetchWtrChapterFallback(rawId: string, chapterNo: number): Promise<{ paragraphs: string[]; chapterInfo: any; isRawChinese: boolean } | null> {
    const cacheKey = String(rawId);
    let cached = wtrMirrorCache.get(cacheKey);
    if (cached && Date.now() > cached.expires) {
      wtrMirrorCache.delete(cacheKey);
      cached = undefined;
    }

    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    let engTitle = cached?.engTitle || '';
    let rawTitle = cached?.rawTitle || '';
    let chapterInfo: any = null;

    // 1. Fetch WTR-Lab chapter shell via translate.goog to obtain exact chapter metadata + Chinese/English titles
    try {
      const shellUrl = toTranslateGoogUrl(`https://wtr-lab.com/en/novel/${rawId}/serie/chapter-${chapterNo}`);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const shellRes = await fetch(shellUrl, { headers: { 'User-Agent': ua }, signal: ctrl.signal });
      clearTimeout(timer);
      if (shellRes.ok) {
        const html = await shellRes.text();
        const nd = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (nd) {
          const pp = JSON.parse(nd[1])?.props?.pageProps;
          const sd = pp?.serie?.serie_data;
          chapterInfo = pp?.serie?.chapter || null;
          if (!engTitle) {
            engTitle = cleanWtrTitleServer(sd?.data?.title || sd?.title || '');
          }
          if (!rawTitle) {
            if (sd?.data?.raw_title_b64) {
              try {
                rawTitle = Buffer.from(sd.data.raw_title_b64, 'base64').toString('utf8').trim();
              } catch {}
            }
            if (!rawTitle) {
              rawTitle = cleanWtrTitleServer(sd?.data?.raw?.title || '');
            }
          }
        }
      }
    } catch (e: any) {
      console.warn('[WTR-Lab Fallback] Shell metadata error:', e?.message);
    }

    if (!cached) {
      cached = {
        expires: Date.now() + 1000 * 60 * 60,
        engTitle,
        rawTitle
      };
      wtrMirrorCache.set(cacheKey, cached);
    } else {
      if (engTitle) cached.engTitle = engTitle;
      if (rawTitle) cached.rawTitle = rawTitle;
    }

    const chName = (chapterInfo?.name || '').trim();

    // 2. If Chinese raw title is present, search & resolve via www-biquge-tw.translate.goog
    if (rawTitle && /[\u4e00-\u9fa5]/.test(rawTitle)) {
      let tradTitle = '';
      try {
        const trRes = await fetch(`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=zh-CN&tl=zh-TW&q=${encodeURIComponent(rawTitle)}`);
        if (trRes.ok) {
          const trData = await trRes.json();
          tradTitle = Array.isArray(trData) ? (Array.isArray(trData[0]) ? trData[0][0] : trData[0]) : '';
        }
      } catch {}

      try {
        if (!cached.biqugeBookId) {
          const cleanNoPunc = rawTitle.replace(/[，,。：:！!？?《》]/g, ' ').trim();
          const clauses = rawTitle.split(/[，,：:\s]+/).map(s => s.trim()).filter(s => s.length >= 3);
          const searchQueries = Array.from(new Set([rawTitle, tradTitle, cleanNoPunc, ...clauses.slice(-1), ...clauses.slice(0, 1)])).filter(Boolean);
          const targetNorm = normalizeCjkTitle(rawTitle);
          const tradNorm = tradTitle ? normalizeCjkTitle(tradTitle) : targetNorm;

          for (const sq of searchQueries) {
            if (cached.biqugeBookId) break;
            const searchUrl = toTranslateGoogUrl(`https://www.biquge.tw/search/?searchkey=${encodeURIComponent(sq)}`);
            const sRes = await fetch(searchUrl, { headers: { 'User-Agent': ua } });
            if (!sRes.ok) continue;
            const sHtml = await sRes.text();
            const $ = cheerio.load(sHtml);
            const candidates: { bookId: string; title: string; score: number }[] = [];
            $('a[href*="/book/"]').each((_, el) => {
              const href = $(el).attr('href') || '';
              const m = href.match(/\/book\/(\d+)\.html/);
              if (!m) return;
              const t = $(el).text().trim();
              if (!t || t.includes('章') || t.length < 2) return;
              const norm = normalizeCjkTitle(t);
              let score = 0;
              if (norm === targetNorm || norm === tradNorm) {
                score = 100;
              } else if (
                norm.includes(targetNorm) || targetNorm.includes(norm) ||
                norm.includes(tradNorm) || tradNorm.includes(norm)
              ) {
                score = 75;
              } else {
                // Character overlap ratio between CJK titles (handles slight Simplified/Traditional variants)
                const targetChars = new Set([...tradNorm, ...targetNorm]);
                let overlap = 0;
                for (const ch of norm) {
                  if (targetChars.has(ch)) overlap++;
                }
                const ratio = overlap / Math.max(norm.length, tradNorm.length, 1);
                if (ratio >= 0.7) score = Math.round(ratio * 70);
              }
              if (score > 0 && !candidates.some(c => c.bookId === m[1])) {
                candidates.push({ bookId: m[1], title: t, score });
              }
            });
            candidates.sort((a, b) => b.score - a.score);
            if (candidates[0]) {
              cached.biqugeBookId = candidates[0].bookId;
            }
          }
        }

        if (cached.biqugeBookId && (!cached.biqugeChapters || cached.biqugeChapters.size === 0)) {
          const indexUrl = toTranslateGoogUrl(`https://www.biquge.tw/book/${cached.biqugeBookId}/`);
          const iRes = await fetch(indexUrl, { headers: { 'User-Agent': ua } });
          if (iRes.ok) {
            const iHtml = await iRes.text();
            const $i = cheerio.load(iHtml);
            const chMap = new Map<number, string>();
            let seqIdx = 0;
            $i(`a[href*="/book/${cached.biqugeBookId}/"]`).each((_, a) => {
              const href = $i(a).attr('href') || '';
              const m = href.match(new RegExp(`/book/${cached.biqugeBookId}/(\\d+\\.html)`));
              if (!m) return;
              const title = $i(a).text().trim();
              if (!title || title === '开始阅读' || title === '章节目录') return;
              seqIdx++;
              const parsedNo = parseChineseChapterOrder(title);
              if (parsedNo && !chMap.has(parsedNo)) {
                chMap.set(parsedNo, m[1]);
              }
              if (!chMap.has(-seqIdx)) {
                chMap.set(-seqIdx, m[1]);
              }
            });
            cached.biqugeChapters = chMap;
          }
        }

        if (cached.biqugeBookId && cached.biqugeChapters) {
          const chFile = cached.biqugeChapters.get(chapterNo) || cached.biqugeChapters.get(-chapterNo);
          if (chFile) {
            const chUrl = toTranslateGoogUrl(`https://www.biquge.tw/book/${cached.biqugeBookId}/${chFile}`);
            const cRes = await fetch(chUrl, { headers: { 'User-Agent': ua } });
            if (cRes.ok) {
              const cHtml = await cRes.text();
              const $c = cheerio.load(cHtml);
              const rawParas = $c('#chaptercontent p, #content p, .content p, #nr1 p')
                .map((_, p) => $c(p).text().trim())
                .get()
                .filter(line => line.length > 0 && !line.includes('biquge') && !line.includes('笔趣阁') && !line.includes('本章未完'));
              if (rawParas.length > 0) {
                return { paragraphs: rawParas, chapterInfo, isRawChinese: true };
              }
            }
          }
        }
      } catch (bqErr: any) {
        console.warn('[WTR-Lab Fallback] Biquge mirror error:', bqErr?.message);
      }

      // 2b. Try uukanshu-cc.translate.goog as secondary Chinese mirror
      try {
        if (!cached.uukanshuBookId) {
          const targetNorm = normalizeCjkTitle(rawTitle);
          const uSearch = toTranslateGoogUrl(`https://www.uukanshu.cc/search?searchkey=${encodeURIComponent(rawTitle)}`);
          const uRes = await fetch(uSearch, { headers: { 'User-Agent': ua } });
          if (uRes.ok) {
            const uHtml = await uRes.text();
            const $u = cheerio.load(uHtml);
            $u('a[href*="/book/"]').each((_, el) => {
              if (cached?.uukanshuBookId) return;
              const href = $u(el).attr('href') || '';
              const m = href.match(/\/book\/(\d+)/);
              const t = $u(el).text().trim();
              if (m && t && normalizeCjkTitle(t) === targetNorm) {
                cached!.uukanshuBookId = m[1];
              }
            });
          }
        }
        if (cached.uukanshuBookId && (!cached.uukanshuChapters || cached.uukanshuChapters.size === 0)) {
          const idxUrl = toTranslateGoogUrl(`https://www.uukanshu.cc/book/${cached.uukanshuBookId}/`);
          const iRes = await fetch(idxUrl, { headers: { 'User-Agent': ua } });
          if (iRes.ok) {
            const $i = cheerio.load(await iRes.text());
            const chMap = new Map<number, string>();
            let seqIdx = 0;
            $i('dd a, #list-chapterAll dd a, .listmain dd a').each((_, a) => {
              const href = $i(a).attr('href') || '';
              const m = href.match(/\/book\/\d+\/(\d+\.html)/);
              if (!m) return;
              seqIdx++;
              const title = $i(a).text().trim();
              const parsedNo = parseChineseChapterOrder(title);
              if (parsedNo && !chMap.has(parsedNo)) chMap.set(parsedNo, m[1]);
              if (!chMap.has(-seqIdx)) chMap.set(-seqIdx, m[1]);
            });
            cached.uukanshuChapters = chMap;
          }
        }
        if (cached.uukanshuBookId && cached.uukanshuChapters) {
          const chFile = cached.uukanshuChapters.get(chapterNo) || cached.uukanshuChapters.get(-chapterNo);
          if (chFile) {
            const chUrl = toTranslateGoogUrl(`https://www.uukanshu.cc/book/${cached.uukanshuBookId}/${chFile}`);
            const cRes = await fetch(chUrl, { headers: { 'User-Agent': ua } });
            if (cRes.ok) {
              const $c = cheerio.load(await cRes.text());
              const textBlock = $c('#readcotent, #content, .readcotent').text().trim();
              const rawParas = textBlock
                .split(/\n+/)
                .map(s => s.trim())
                .filter(s => s.length > 0 && !s.includes('uukanshu') && !s.includes('UU看书'));
              if (rawParas.length > 0) {
                return { paragraphs: rawParas, chapterInfo, isRawChinese: true };
              }
            }
          }
        }
      } catch (uuErr: any) {
        console.warn('[WTR-Lab Fallback] UUkanshu mirror error:', uuErr?.message);
      }
    }

    // 3. If novel has an English title, try FreeWebNovel (for popular licensed/translated/Korean/Chinese titles)
    if (engTitle) {
      try {
        if (!cached.freewebnovelSlug) {
          const slugCandidate = engTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const searchHtml = (await (cloudscraper as any)({
            method: 'GET',
            url: `https://freewebnovel.com/search?searchkey=${encodeURIComponent(engTitle)}`,
            headers: { 'User-Agent': ua, 'Referer': 'https://freewebnovel.com/' }
          }).catch(() => '')) as string;
          if (searchHtml) {
            const $f = cheerio.load(searchHtml);
            const firstHref = $f('.li-row .tit a, .pic a, a[href*="/novel/"]').first().attr('href') || '';
            const slugMatch = firstHref.match(/\/novel\/([^/?#]+)/);
            if (slugMatch) cached.freewebnovelSlug = slugMatch[1];
          }
          if (!cached.freewebnovelSlug && slugCandidate) {
            cached.freewebnovelSlug = slugCandidate;
          }
        }

        if (cached.freewebnovelSlug) {
          const fwnChapterUrl = `https://freewebnovel.com/novel/${cached.freewebnovelSlug}/chapter-${chapterNo}`;
          const fwnHtml = (await (cloudscraper as any)({
            method: 'GET',
            url: fwnChapterUrl,
            headers: { 'User-Agent': ua, 'Referer': 'https://freewebnovel.com/' }
          }).catch(() => '')) as string;
          if (fwnHtml && !isCloudflareResponse(fwnHtml)) {
            const $c = cheerio.load(fwnHtml);
            const paras = $c('#article p, .txt p')
              .map((_, p) => $c(p).text().trim())
              .get()
              .filter(p => p.length > 0 && !p.toLowerCase().includes('freewebnovel'));
            if (paras.length > 0) {
              return { paragraphs: paras, chapterInfo: chapterInfo || (chName ? { name: chName } : null), isRawChinese: false };
            }
          }
        }
      } catch (fwnErr: any) {
        console.warn('[WTR-Lab Fallback] FreeWebNovel error:', fwnErr?.message);
      }
    }

    return null;
  }

  // Dedicated endpoint for WTR-Lab decrypted chapters
  app.post('/api/wtrlab/chapter', async (req, res) => {
    try {
      const { raw_id, chapter_no, service = 'en', language = 'en', cookie } = req.body;
      if (!raw_id || !chapter_no) {
        return res.status(400).json({ error: 'raw_id and chapter_no are required' });
      }

      console.log(`[WTR-Lab] Fetching chapter: raw_id=${raw_id}, chapter_no=${chapter_no}, preferred_service=${service}, lang=${language}`);
      const userCookie = sanitizeCookie(cookie || (req.headers['x-proxy-cookie'] as string) || '');

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': `https://wtr-lab.com/en/novel/${raw_id}/serie/chapter-${chapter_no}`
      };
      if (userCookie) {
        headers['Cookie'] = userCookie;
      }

      // Determine requested service - default to 'en' (English AI)
      let requestedService = (service || language || 'en').toLowerCase();
      if (requestedService === 'arabic') requestedService = 'ar';
      if (requestedService === 'english') requestedService = 'en';

      let servicesToTry = ['ai', 'webplus', 'web', 'raw'];
      if (requestedService === 'en') {
        servicesToTry = ['ai', 'webplus', 'web', 'raw'];
      } else if (requestedService === 'webplus') {
        servicesToTry = ['webplus', 'ai', 'web', 'raw'];
      } else if (requestedService === 'web') {
        servicesToTry = ['web', 'webplus', 'ai', 'raw'];
      } else if (requestedService === 'raw' || requestedService === 'zh') {
        servicesToTry = ['raw', 'web'];
      } else if (requestedService === 'ar') {
        servicesToTry = ['ai', 'webplus', 'web', 'raw'];
      }

      let bestParagraphs: string[] = [];
      let chapterInfo: any = null;
      let requireTurnstile = false;
      let hitWafBlock = false;

      for (const s of servicesToTry) {
        const payload = {
          translate: s,
          language: 'en',
          raw_id: Number(raw_id),
          chapter_no: Number(chapter_no),
          retry: false,
          force_retry: false
        };

        try {
          const ctrl = new AbortController();
          const timeout = setTimeout(() => ctrl.abort(), 6000);
          const wtrRes = await fetch('https://wtr-lab.com/api/reader/get', {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            signal: ctrl.signal
          });
          clearTimeout(timeout);

          const rawText = await wtrRes.text();
          if (wtrRes.status === 403 || isCloudflareResponse(rawText) || !rawText.trim().startsWith('{')) {
            hitWafBlock = true;
            console.warn(`[WTR-Lab] Direct reader/get blocked (${wtrRes.status}), switching to automatic mirror fallback.`);
            break;
          }

          const json = JSON.parse(rawText);
          if (json.requireTurnstile) {
            requireTurnstile = true;
            console.warn(`[WTR-Lab] Service ${s} required Turnstile, trying fallback service...`);
            continue;
          }

          if (json.chapter) {
            chapterInfo = json.chapter;
          }

          let rawBody = json?.data?.data?.body || json?.data?.body;
          let terms = json?.data?.data?.glossary_data?.terms || json?.data?.glossary_data?.terms || [];

          if (!rawBody && json.content_url) {
            try {
              const contentPath = json.content_url.startsWith('http')
                ? json.content_url
                : `https://wtr-lab.com${json.content_url.startsWith('/') ? '' : '/'}${json.content_url}`;
              const contentRes = await fetch(contentPath, { headers });
              if (contentRes.ok) {
                const contentJson = await contentRes.json();
                rawBody = contentJson?.data?.data?.body || contentJson?.data?.body || contentJson?.body;
                terms = contentJson?.data?.data?.glossary_data?.terms || contentJson?.data?.glossary_data?.terms || terms;
              }
            } catch (err: any) {
              console.warn('[WTR-Lab] Failed to fetch content_url:', err.message);
            }
          }

          function replaceGlossary(text: string, glossaryTerms: any[]): string {
            if (!text || !glossaryTerms || !Array.isArray(glossaryTerms) || glossaryTerms.length === 0) return text;
            return text.replace(/※(\d+)[⛬〓]*/g, (_, idxStr) => {
              const idx = parseInt(idxStr, 10);
              const term = glossaryTerms[idx];
              if (Array.isArray(term)) return term[0] || '';
              if (typeof term === 'string') return term;
              return '';
            });
          }

          let extracted: string[] = [];
          if (Array.isArray(rawBody)) {
            extracted = rawBody.map(p => {
              const str = typeof p === 'string' ? p : (p?.text || JSON.stringify(p));
              return replaceGlossary(str, terms).trim();
            }).filter(Boolean);
          } else if (rawBody && typeof rawBody === 'string') {
            if (rawBody.startsWith('arr:') || rawBody.startsWith('str:')) {
              const decrypted = await decryptWtrPayload(rawBody);
              if (Array.isArray(decrypted)) {
                extracted = decrypted.map(p => {
                  const str = typeof p === 'string' ? p : (p?.text || JSON.stringify(p));
                  return replaceGlossary(str, terms).trim();
                }).filter(Boolean);
              } else if (typeof decrypted === 'string') {
                extracted = decrypted.split(/\n+/).map(l => replaceGlossary(l.trim(), terms)).filter(Boolean);
              }
            } else {
              extracted = rawBody.split(/\n+/).map(l => replaceGlossary(l.trim(), terms)).filter(Boolean);
            }
          }

          if (extracted.length > 0) {
            const joinedText = extracted.join(' ');
            if (joinedText.includes('AI Translation Requires Registration') || joinedText.includes('Guests can preview')) {
              console.warn(`[WTR-Lab] Service ${s} requires registration, skipping to next service...`);
              continue;
            }
            bestParagraphs = extracted;
            break;
          }
        } catch (e: any) {
          console.warn(`[WTR-Lab] Service ${s} attempt failed:`, e.message);
        }
      }

      // Automatic fallback when Cloudflare WAF blocks direct reader/get or no body returned
      if (bestParagraphs.length === 0 && (hitWafBlock || !requireTurnstile)) {
        const fallback = await fetchWtrChapterFallback(String(raw_id), Number(chapter_no));
        if (fallback && fallback.paragraphs.length > 0) {
          bestParagraphs = fallback.paragraphs;
          if (!chapterInfo && fallback.chapterInfo) {
            chapterInfo = fallback.chapterInfo;
          }
        }
      }

      if (bestParagraphs.length > 0) {
        const sampleText = bestParagraphs.slice(0, 5).join(' ');
        const hasEnglish = /[a-zA-Z]{3,}/.test(sampleText);
        const containsChinese = /[\u4e00-\u9fa5]/.test(sampleText);

        if (requestedService === 'ar') {
          console.log(`[WTR-Lab] Translating chapter ${chapter_no} to Arabic...`);
          try {
            bestParagraphs = await translateParagraphs(bestParagraphs, 'ar');
          } catch (trErr) {
            console.warn('[WTR-Lab] Arabic translation error:', trErr);
          }
        } else if (containsChinese && !hasEnglish && requestedService !== 'raw' && requestedService !== 'zh') {
          console.log(`[WTR-Lab] Translating Chinese chapter ${chapter_no} to English...`);
          try {
            bestParagraphs = await translateParagraphs(bestParagraphs, 'en');
          } catch (trErr) {
            console.warn('[WTR-Lab] English translation error:', trErr);
          }
        }

        return res.json({
          success: true,
          chapter: chapterInfo,
          paragraphs: bestParagraphs,
          service: requestedService
        });
      }

      if (requireTurnstile) {
        return res.status(200).json({ success: false, requireTurnstile: true, error: 'Turnstile check required' });
      }

      return res.status(200).json({ success: false, error: 'No chapter body returned from WTR-Lab' });
    } catch (err: any) {
      console.error('[WTR-Lab Chapter Handler] Error:', err);
      return res.status(500).json({ error: err.message });
    }
  });

  // Dedicated endpoint for LightNovelPub / FreeWebNovel Search & Popular list
  app.get('/api/lightnovelpub/search', async (req, res) => {
    try {
      const rawQuery = (req.query.q as string || req.query.query as string || '').trim();
      if (!rawQuery) {
        return res.json({ success: true, novels: [] });
      }

      console.log(`[LightNovelPub Search] Raw Query: "${rawQuery}"`);

      // Arabic to English Novel Title and Keyword Dictionary
      const arabicTranslations: Record<string, string> = {
        'سيد الظلال': 'Shadow Slave',
        'ظل': 'Shadow',
        'الظلال': 'Shadow',
        'سولو ليفلينغ': 'Solo Leveling',
        'سولو ليفلنج': 'Solo Leveling',
        'سولو': 'Solo Leveling',
        'سيد الأسرار': 'Lord of the Mysteries',
        'سيد الاسرار': 'Lord of the Mysteries',
        'قس المجانين': 'Reverend Insanity',
        'قارئ كلي المعرفة': 'Omniscient Reader',
        'وجهة نظر القارئ': 'Omniscient Reader',
        'الساحر الأعظم': 'Supreme Magus',
        'الساحر الاعظم': 'Supreme Magus',
        'بداية بعد النهاية': 'The Beginning After The End',
        'البداية بعد النهاية': 'The Beginning After The End',
        'فصل النخبة': 'Classroom of the Elite',
        'فصل النخب': 'Classroom of the Elite',
        'فصل العباقرة': 'Classroom of the Elite',
        'تناسخ': 'Reincarnation',
        'اعادة تجسيد': 'Reincarnation',
        'تجسد': 'Reincarnation',
        'نظام': 'System',
        'سحر': 'Magic',
        'ساحر': 'Mage',
        'تنين': 'Dragon',
        'ملك': 'King',
        'امبراطور': 'Emperor',
        'إمبراطور': 'Emperor',
        'سيف': 'Sword',
        'موت': 'Death',
        'زراعة': 'Cultivation',
        'فنون قتالية': 'Martial',
        'اوفرلورد': 'Overlord',
        'سلايم': 'Slime',
        'موشوكو تينسي': 'Mushoku Tensei',
        'عالم اخر': 'Another World',
        'وحش': 'Monster',
        'شيطان': 'Demon',
        'اله': 'God',
        'إله': 'God'
      };

      const novels: any[] = [];
      const seenUrls = new Set<string>();

      // Check if query is a direct URL or hyphenated slug
      let directSlug = '';
      if (rawQuery.includes('lightnovelpub.me') || rawQuery.includes('freewebnovel.com') || rawQuery.startsWith('http')) {
        const match = rawQuery.match(/(?:book\/|novel\/)?([a-zA-Z0-9_-]+)(?:\.html)?(?:\/)?(?:[?#].*)?$/);
        if (match && match[1] && match[1] !== 'book' && match[1] !== 'search') {
          directSlug = match[1];
        }
      } else if (/^[a-zA-Z0-9_-]+$/.test(rawQuery) && rawQuery.includes('-')) {
        directSlug = rawQuery;
      }

      if (directSlug) {
        const formattedTitle = directSlug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        const directUrl = `https://lightnovelpub.me/book/${directSlug}`;
        seenUrls.add(directUrl);
        novels.push({
          id: `scr-lightnovelpub-${directSlug}`,
          sourceId: 'lightnovelpub',
          title: formattedTitle,
          cover: `/api/proxy?url=${encodeURIComponent(`https://freewebnovel.com/files/article/image/${directSlug}.jpg`)}`,
          url: directUrl
        });
      }

      // Determine English keywords to search
      const searchKeywords: string[] = [];
      if (directSlug) {
        searchKeywords.push(directSlug.replace(/-/g, ' '));
        searchKeywords.push(directSlug);
      }
      searchKeywords.push(rawQuery);

      let translated = rawQuery;
      for (const [arKey, enVal] of Object.entries(arabicTranslations)) {
        if (rawQuery.includes(arKey) || rawQuery === arKey) {
          searchKeywords.unshift(enVal);
          translated = rawQuery.replace(new RegExp(arKey, 'g'), enVal);
        }
      }
      if (translated !== rawQuery && !searchKeywords.includes(translated)) {
        searchKeywords.unshift(translated);
      }

      // Search across candidates
      for (const kw of Array.from(new Set(searchKeywords))) {
        if (novels.length >= 10) break;
        const cleanKw = kw.trim();
        if (!cleanKw) continue;

        // 1. FreeWebNovel GET Search
        try {
          const fwnSearchUrl = `https://freewebnovel.com/search?searchkey=${encodeURIComponent(cleanKw)}`;
          const fwnHtml = (await (cloudscraper as any)({
            method: 'GET',
            url: fwnSearchUrl,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': 'https://freewebnovel.com/'
            }
          })) as string;

          if (fwnHtml) {
            const $ = cheerio.load(fwnHtml);
            $('.pic, .item, .book-item, li, .novel-item').each((_, el) => {
              const titA = $(el).find('.tit a, h3 a, h4 a, .title a, a[title]').first();
              const picA = $(el).find('.pic a, a[href*="/book/"], a[href$=".html"]').first();
              const a = titA.length ? titA : picA;
              const img = $(el).find('.pic img, img').first();

              let href = a.attr('href') || '';
              if (!href || href.includes('/chapter-') || href.includes('/cchapter-')) return;

              // Extract slug from /book/{slug} or /{slug}.html
              const slugMatch = href.match(/(?:book\/)?([a-zA-Z0-9_-]+)(?:\.html)?(?:\/)?$/);
              if (!slugMatch || !slugMatch[1]) return;
              const slug = slugMatch[1];
              const standardUrl = `https://lightnovelpub.me/book/${slug}`;

              const title = a.attr('title') || a.text().trim() || img.attr('alt') || img.attr('title') || '';
              let cover = img.attr('src') || img.attr('data-src') || '';
              if (cover && cover.startsWith('/')) {
                cover = 'https://freewebnovel.com' + cover;
              }

              if (title && !seenUrls.has(standardUrl)) {
                seenUrls.add(standardUrl);
                novels.push({
                  id: `scr-lightnovelpub-${slug}`,
                  sourceId: 'lightnovelpub',
                  title,
                  cover: cover ? `/api/proxy?url=${encodeURIComponent(cover)}` : '',
                  url: standardUrl
                });
              }
            });
          }
        } catch (err: any) {
          console.warn(`[LightNovelPub Search] FWN GET failed for "${cleanKw}":`, err.message);
        }

        // 2. FreeWebNovel POST Search
        if (novels.length === 0) {
          try {
            const fwnPostHtml = (await (cloudscraper as any)({
              method: 'POST',
              url: 'https://freewebnovel.com/search/',
              form: { searchkey: cleanKw },
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Referer': 'https://freewebnovel.com/'
              }
            })) as string;

            if (fwnPostHtml) {
              const $ = cheerio.load(fwnPostHtml);
              $('.pic, .item, .book-item, li, .novel-item').each((_, el) => {
                const titA = $(el).find('.tit a, h3 a, h4 a, .title a, a[title]').first();
                const picA = $(el).find('.pic a, a[href*="/book/"], a[href$=".html"]').first();
                const a = titA.length ? titA : picA;
                const img = $(el).find('.pic img, img').first();

                let href = a.attr('href') || '';
                if (!href || href.includes('/chapter-') || href.includes('/cchapter-')) return;

                const slugMatch = href.match(/(?:book\/)?([a-zA-Z0-9_-]+)(?:\.html)?(?:\/)?$/);
                if (!slugMatch || !slugMatch[1]) return;
                const slug = slugMatch[1];
                const standardUrl = `https://lightnovelpub.me/book/${slug}`;

                const title = a.attr('title') || a.text().trim() || img.attr('alt') || img.attr('title') || '';
                let cover = img.attr('src') || img.attr('data-src') || '';
                if (cover && cover.startsWith('/')) {
                  cover = 'https://freewebnovel.com' + cover;
                }

                if (title && !seenUrls.has(standardUrl)) {
                  seenUrls.add(standardUrl);
                  novels.push({
                    id: `scr-lightnovelpub-${slug}`,
                    sourceId: 'lightnovelpub',
                    title,
                    cover: cover ? `/api/proxy?url=${encodeURIComponent(cover)}` : '',
                    url: standardUrl
                  });
                }
              });
            }
          } catch (err: any) {
            console.warn(`[LightNovelPub Search] FWN POST failed for "${cleanKw}":`, err.message);
          }
        }

        // 3. Direct LightNovelPub GET Search
        if (novels.length === 0) {
          try {
            const lnpSearchUrl = `https://lightnovelpub.me/search?keyword=${encodeURIComponent(cleanKw)}`;
            const lnpHtml = (await (cloudscraper as any)({
              method: 'GET',
              url: lnpSearchUrl,
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Referer': 'https://lightnovelpub.me/'
              }
            })) as string;

            if (lnpHtml) {
              const $ = cheerio.load(lnpHtml);
              $('.pic, .item, .book-item, li, .novel-item').each((_, el) => {
                const titA = $(el).find('.tit a, h3 a, h4 a, .title a, a[title]').first();
                const picA = $(el).find('.pic a, a[href*="/book/"]').first();
                const a = titA.length ? titA : picA;
                const img = $(el).find('.pic img, img').first();

                let href = a.attr('href') || '';
                if (!href || href.includes('/chapter-') || href.includes('/cchapter-')) return;

                const slugMatch = href.match(/(?:book\/)?([a-zA-Z0-9_-]+)(?:\.html)?(?:\/)?$/);
                if (!slugMatch || !slugMatch[1]) return;
                const slug = slugMatch[1];
                const standardUrl = `https://lightnovelpub.me/book/${slug}`;

                const title = a.attr('title') || a.text().trim() || img.attr('alt') || img.attr('title') || '';
                let cover = img.attr('src') || img.attr('data-src') || '';
                if (cover && cover.startsWith('/')) {
                  cover = 'https://lightnovelpub.me' + cover;
                }

                if (title && !seenUrls.has(standardUrl)) {
                  seenUrls.add(standardUrl);
                  novels.push({
                    id: `scr-lightnovelpub-${slug}`,
                    sourceId: 'lightnovelpub',
                    title,
                    cover: cover ? `/api/proxy?url=${encodeURIComponent(cover)}` : '',
                    url: standardUrl
                  });
                }
              });
            }
          } catch (err: any) {
            console.warn(`[LightNovelPub Search] LNP search failed for "${cleanKw}":`, err.message);
          }
        }
      }

      // 4. Fallback: Curated Popular light novels fuzzy search
      if (novels.length === 0) {
        const topCatalog = [
          { title: 'Daily Intelligence System: Financial Independence', slug: 'daily-intelligence-system-financial-independence', cover: 'https://freewebnovel.com/files/article/image/daily-intelligence-system-financial-independence.jpg', url: 'https://lightnovelpub.me/book/daily-intelligence-system-financial-independence' },
          { title: 'Shadow Slave', slug: 'shadow-slave', cover: 'https://freewebnovel.com/files/article/image/4/4127/4127s.jpg', url: 'https://lightnovelpub.me/book/shadow-slave' },
          { title: 'Lord of the Mysteries', slug: 'lord-of-the-mysteries', cover: 'https://freewebnovel.com/files/article/image/1/1169/1169s.jpg', url: 'https://lightnovelpub.me/book/lord-of-the-mysteries' },
          { title: 'Solo Leveling', slug: 'solo-leveling', cover: 'https://freewebnovel.com/files/article/image/0/68/68s.jpg', url: 'https://lightnovelpub.me/book/solo-leveling' },
          { title: 'Reverend Insanity', slug: 'reverend-insanity', cover: 'https://freewebnovel.com/files/article/image/1/1168/1168s.jpg', url: 'https://lightnovelpub.me/book/reverend-insanity' },
          { title: 'Omniscient Reader\'s Viewpoint', slug: 'omniscient-readers-viewpoint', cover: 'https://freewebnovel.com/files/article/image/1/1231/1231s.jpg', url: 'https://lightnovelpub.me/book/omniscient-readers-viewpoint' },
          { title: 'The Beginning After The End', slug: 'the-beginning-after-the-end', cover: 'https://freewebnovel.com/files/article/image/0/23/23s.jpg', url: 'https://lightnovelpub.me/book/the-beginning-after-the-end' },
          { title: 'Supreme Magus', slug: 'supreme-magus', cover: 'https://freewebnovel.com/files/article/image/1/1393/1393s.jpg', url: 'https://lightnovelpub.me/book/supreme-magus' },
          { title: 'Classroom of the Elite', slug: 'classroom-of-the-elite', cover: 'https://freewebnovel.com/files/article/image/1/1410/1410s.jpg', url: 'https://lightnovelpub.me/book/classroom-of-the-elite' },
          { title: 'Overlord', slug: 'overlord', cover: 'https://freewebnovel.com/files/article/image/0/150/150s.jpg', url: 'https://lightnovelpub.me/book/overlord' },
          { title: 'Release That Witch', slug: 'release-that-witch', cover: 'https://freewebnovel.com/files/article/image/0/39/39s.jpg', url: 'https://lightnovelpub.me/book/release-that-witch' },
          { title: 'Against the Gods', slug: 'against-the-gods', cover: 'https://freewebnovel.com/files/article/image/0/1/1s.jpg', url: 'https://lightnovelpub.me/book/against-the-gods' },
          { title: 'Martial Peak', slug: 'martial-peak', cover: 'https://freewebnovel.com/files/article/image/0/56/56s.jpg', url: 'https://lightnovelpub.me/book/martial-peak' },
          { title: 'Second Life Ranker', slug: 'second-life-ranker', cover: 'https://freewebnovel.com/files/article/image/1/1404/1404s.jpg', url: 'https://lightnovelpub.me/book/second-life-ranker' },
          { title: 'The Primal Hunter', slug: 'the-primal-hunter', cover: 'https://freewebnovel.com/files/article/image/4/4283/4283s.jpg', url: 'https://lightnovelpub.me/book/the-primal-hunter' },
          { title: 'He Who Fights With Monsters', slug: 'he-who-fights-with-monsters', cover: 'https://freewebnovel.com/files/article/image/3/3688/3688s.jpg', url: 'https://lightnovelpub.me/book/he-who-fights-with-monsters' },
          { title: 'Defiance of the Fall', slug: 'defiance-of-the-fall', cover: 'https://freewebnovel.com/files/article/image/3/3697/3697s.jpg', url: 'https://lightnovelpub.me/book/defiance-of-the-fall' }
        ];

        const lowerQuery = rawQuery.toLowerCase();
        const matched = topCatalog.filter(c => 
          c.title.toLowerCase().includes(lowerQuery) ||
          c.slug.includes(lowerQuery) ||
          searchKeywords.some(sk => c.title.toLowerCase().includes(sk.toLowerCase()) || sk.toLowerCase().includes(c.title.toLowerCase()))
        );

        for (const item of matched) {
          if (!seenUrls.has(item.url)) {
            seenUrls.add(item.url);
            novels.push({
              id: `scr-lightnovelpub-${item.slug}`,
              sourceId: 'lightnovelpub',
              title: item.title,
              cover: item.cover ? `/api/proxy?url=${encodeURIComponent(item.cover)}` : '',
              url: item.url
            });
          }
        }
      }

      console.log(`[LightNovelPub Search] Total found: ${novels.length} for query: "${rawQuery}"`);
      return res.json({ success: true, novels });
    } catch (err: any) {
      console.error('[LightNovelPub Search Route] Error:', err);
      return res.status(500).json({ success: false, error: err.message, novels: [] });
    }
  });

  // Dedicated endpoint for LightNovelPub Novel Details & Full Chapters
  app.get('/api/lightnovelpub/novel', async (req, res) => {
    try {
      const targetUrl = (req.query.url as string || req.query.slug as string || '').trim();
      if (!targetUrl) {
        return res.status(400).json({ error: 'url or slug is required' });
      }

      const slugMatch = targetUrl.match(/(?:book\/|novel\/)?([a-zA-Z0-9_-]+)(?:\.html)?(?:\/)?(?:[?#].*)?$/);
      const slug = slugMatch && slugMatch[1] ? slugMatch[1] : targetUrl;
      const standardUrl = `https://lightnovelpub.me/book/${slug}`;

      console.log(`[LightNovelPub Novel] Fetching details for slug: "${slug}"`);

      let title = slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      let cover = '';
      let description = '';
      let author = 'Unknown';
      let chapters: any[] = [];
      let totalChaptersPages = 1;
      let totalChapters = 0;

      // 1. Try FreeWebNovel AJAX Chapters
      const fwnAjaxCandidates = [
        `https://freewebnovel.com/book/${slug}.html?ajax=chapters&page=1&pageSize=300`,
        `https://freewebnovel.com/${slug}.html?ajax=chapters&page=1&pageSize=300`,
        `https://freewebnovel.com/book/${slug}?ajax=chapters&page=1&pageSize=300`
      ];

      for (const ajaxUrl of fwnAjaxCandidates) {
        try {
          const ajaxHtml = (await (cloudscraper as any)({
            method: 'GET',
            url: ajaxUrl,
            headers: {
              'X-Requested-With': 'XMLHttpRequest',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': 'https://freewebnovel.com/'
            }
          })) as string;

          if (ajaxHtml) {
            let json: any = null;
            try {
              json = JSON.parse(ajaxHtml);
            } catch {}

            if (json && json.html) {
              totalChaptersPages = json.totalPage || 1;
              totalChapters = json.totalChapters || 0;
              const $ch = cheerio.load(json.html);
              $ch('a').each((_, el) => {
                const chTitle = $ch(el).attr('title') || $ch(el).text().trim();
                const href = $ch(el).attr('href') || '';
                if (chTitle && href) {
                  const fullUrl = href.startsWith('http') ? href : `https://freewebnovel.com${href}`;
                  const chSlug = href.replace(/^.*\/([^\/]+)(?:\.html)?$/, '$1');
                  chapters.push({
                    id: `lnp-ch-${slug}-${chSlug}`,
                    name: chTitle,
                    url: fullUrl
                  });
                }
              });
              if (chapters.length > 0) break;
            }
          }
        } catch (e: any) {
          // Quiet concise log to prevent huge HTML dumps
          const status = e.statusCode || e.status || (e.message && e.message.includes('404') ? '404' : 'failed');
          // No verbose dump
        }
      }

      // 2. Try fetching HTML metadata via cloudscraper
      const htmlCandidates = [
        `https://freewebnovel.com/${slug}.html`,
        `https://freewebnovel.com/book/${slug}.html`,
        `https://lightnovelpub.me/book/${slug}`
      ];

      for (const pageUrl of htmlCandidates) {
        try {
          const pageHtml = (await (cloudscraper as any)({
            method: 'GET',
            url: pageUrl,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': pageUrl.includes('freewebnovel.com') ? 'https://freewebnovel.com/' : 'https://lightnovelpub.me/'
            }
          })) as string;

          if (pageHtml && !pageHtml.includes('Just a moment') && !pageHtml.includes('Attention Required')) {
            const $ = cheerio.load(pageHtml);
            const parsedTitle = $('h1.novel-title, h1.tit, h1, .tit').first().text().trim() ||
                                $('meta[property="og:title"]').attr('content')?.replace(/ - Light Novel Pub.*$/, '').replace(/ - FreeWebNovel.*$/, '').trim();
            if (parsedTitle) title = parsedTitle;

            const parsedCover = $('.pic img, .novel-cover img, .cover img, img[itemprop="image"]').first().attr('src') ||
                                $('meta[property="og:image"]').attr('content');
            if (parsedCover && !cover) {
              cover = parsedCover.startsWith('http') ? parsedCover : (pageUrl.includes('freewebnovel.com') ? `https://freewebnovel.com${parsedCover}` : `https://lightnovelpub.me${parsedCover}`);
            }

            const parsedAuthor = $('meta[name="og:novel:author"]').attr('content') ||
                                 $('meta[property="og:novel:author"]').attr('content') ||
                                 $('.author a, .novel-info .author, [itemprop="author"]').first().text().trim();
            if (parsedAuthor && author === 'Unknown') author = parsedAuthor;

            const parsedDesc = $('.summary .content, .description, .novel-summary, .inner, meta[property="og:description"]').text().trim() ||
                               $('meta[property="og:description"]').attr('content');
            if (parsedDesc && !description) description = parsedDesc;

            if (chapters.length === 0) {
              $('a[href*="/chapter-"], a[href*="/cchapter-"], a[href*="/chapter/"], .chapter-list a, #idData a').each((_, el) => {
                const href = $(el).attr('href') || '';
                const chTitle = $(el).attr('title') || $(el).text().trim() || `Chapter ${chapters.length + 1}`;
                if (href) {
                  const fullUrl = href.startsWith('http') ? href : (pageUrl.includes('freewebnovel.com') ? `https://freewebnovel.com${href}` : `https://lightnovelpub.me${href}`);
                  if (!chapters.some(c => c.url === fullUrl)) {
                    const chSlug = href.replace(/^.*\/([^\/]+)(?:\.html)?$/, '$1');
                    chapters.push({
                      id: `lnp-ch-${slug}-${chSlug}`,
                      name: chTitle,
                      url: fullUrl
                    });
                  }
                }
              });
            }
            if (chapters.length > 0) break;
          }
        } catch (e: any) {
          // Quiet concise log
        }
      }

      // 3. Fallback: Search FreeWebNovel dynamically if slug is different
      if (chapters.length === 0) {
        try {
          const searchWords = slug.replace(/-/g, ' ');
          const searchHtml = (await (cloudscraper as any)({
            method: 'POST',
            url: 'https://freewebnovel.com/search',
            form: { searchkey: searchWords },
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': 'https://freewebnovel.com/'
            }
          })) as string;

          if (searchHtml && !searchHtml.includes('Just a moment')) {
            const $s = cheerio.load(searchHtml);
            const firstLink = $s('.ul-list1 .con .tit a, .so-list a, .list-novel a, a[href*=".html"]').first();
            const firstHref = firstLink.attr('href');
            if (firstHref) {
              const realSlug = firstHref.replace(/^.*\/([^\/]+)(?:\.html)?$/, '$1');
              const ajaxUrl = `https://freewebnovel.com/${realSlug}.html?ajax=chapters&page=1&pageSize=300`;
              
              const ajaxHtml = (await (cloudscraper as any)({
                method: 'GET',
                url: ajaxUrl,
                headers: {
                  'X-Requested-With': 'XMLHttpRequest',
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                  'Referer': 'https://freewebnovel.com/'
                }
              })) as string;

              if (ajaxHtml) {
                try {
                  const json = JSON.parse(ajaxHtml);
                  if (json && json.html) {
                    const $ch = cheerio.load(json.html);
                    $ch('a').each((_, el) => {
                      const chTitle = $ch(el).attr('title') || $ch(el).text().trim();
                      const href = $ch(el).attr('href') || '';
                      if (chTitle && href) {
                        const fullUrl = href.startsWith('http') ? href : `https://freewebnovel.com${href}`;
                        const chSlug = href.replace(/^.*\/([^\/]+)(?:\.html)?$/, '$1');
                        chapters.push({
                          id: `lnp-ch-${slug}-${chSlug}`,
                          name: chTitle,
                          url: fullUrl
                        });
                      }
                    });
                  }
                } catch {}
              }
            }
          }
        } catch (searchErr) {
          // Quiet
        }
      }

      // 4. Puppeteer fallback for LightNovelPub page
      if (chapters.length === 0) {
        try {
          const pupHtml = await fetchWithPuppeteer(`https://lightnovelpub.me/book/${slug}`);
          if (pupHtml && !pupHtml.includes('Just a moment')) {
            const $ = cheerio.load(pupHtml);
            const parsedTitle = $('h1.novel-title, h1.tit, h1, .tit').first().text().trim();
            if (parsedTitle) title = parsedTitle;

            const parsedCover = $('.pic img, .novel-cover img, .cover img, img[itemprop="image"]').first().attr('src') ||
                                $('meta[property="og:image"]').attr('content');
            if (parsedCover && !cover) {
              cover = parsedCover.startsWith('http') ? parsedCover : `https://lightnovelpub.me${parsedCover}`;
            }

            const parsedDesc = $('.summary .content, .description, .novel-summary, .inner').text().trim();
            if (parsedDesc && !description) description = parsedDesc;

            $('a[href*="/chapter-"], a[href*="/cchapter-"], a[href*="/chapter/"], .chapter-list a, #idData a').each((_, el) => {
              const href = $(el).attr('href') || '';
              const chTitle = $(el).attr('title') || $(el).text().trim();
              if (href && chTitle) {
                const fullUrl = href.startsWith('http') ? href : `https://lightnovelpub.me${href}`;
                if (!chapters.some(c => c.url === fullUrl)) {
                  const chSlug = href.replace(/^.*\/([^\/]+)(?:\.html)?$/, '$1');
                  chapters.push({
                    id: `lnp-ch-${slug}-${chSlug}`,
                    name: chTitle,
                    url: fullUrl
                  });
                }
              }
            });
          }
        } catch (pupErr) {
          // Quiet
        }
      }

      // 5. If chapters are still empty, build generated chapter structure (1..100)
      if (chapters.length === 0) {
        for (let i = 1; i <= 100; i++) {
          chapters.push({
            id: `lnp-ch-${slug}-chapter-${i}`,
            name: `Chapter ${i}`,
            url: `https://lightnovelpub.me/book/${slug}/chapter-${i}`
          });
        }
      }

      return res.json({
        success: true,
        id: `scr-lightnovelpub-${slug}`,
        sourceId: 'lightnovelpub',
        title,
        cover: cover ? `/api/proxy?url=${encodeURIComponent(cover)}` : '',
        url: standardUrl,
        description: description || 'قراءة روايات Light Novel Pub بروابط مباشرة وترجمة سلسة.',
        author,
        chapters,
        totalChapters: totalChapters || chapters.length,
        totalChaptersPages: totalChaptersPages || 1
      });
    } catch (err: any) {
      console.error('[LightNovelPub Novel Route] Error:', err?.message?.slice(0, 100) || err);
      return res.status(500).json({ success: false, error: 'Failed to fetch novel details' });
    }
  });

  // Dedicated endpoint for LightNovelPub Chapter Content
  app.get('/api/lightnovelpub/chapter', async (req, res) => {
    try {
      const chapterUrl = (req.query.url as string || '').trim();
      if (!chapterUrl) {
        return res.status(400).json({ error: 'url is required' });
      }

      console.log(`[LightNovelPub Chapter Content] Fetching chapter from: "${chapterUrl}"`);

      // Derive mirrors
      const candidates: string[] = [chapterUrl];
      
      let novelSlug = '';
      let chSlug = '';
      let chNum = '';

      if (chapterUrl.includes('lightnovelpub.me')) {
        const match = chapterUrl.match(/\/book\/([^\/]+)\/(chapter-[^\/\?#]+|cchapter-[^\/\?#]+)/);
        if (match) {
          novelSlug = match[1];
          chSlug = match[2];
        }
      } else if (chapterUrl.includes('freewebnovel.com')) {
        const match = chapterUrl.match(/(?:book\/)?([^\/]+)\/(chapter-[^\/\?#]+|cchapter-[^\/\?#]+)(?:\.html)?/);
        if (match) {
          novelSlug = match[1];
          chSlug = match[2];
        }
      }

      if (chSlug) {
        const numMatch = chSlug.match(/\d+/);
        if (numMatch) {
          chNum = numMatch[0];
        }
      }

      if (novelSlug) {
        if (chNum) {
          candidates.push(`https://freewebnovel.com/${novelSlug}/chapter-${chNum}.html`);
          candidates.push(`https://freewebnovel.com/book/${novelSlug}/chapter-${chNum}.html`);
          candidates.push(`https://freewebnovel.com/${novelSlug}/cchapter-${chNum}.html`);
        }
        if (chSlug) {
          candidates.push(`https://freewebnovel.com/${novelSlug}/${chSlug}.html`);
          candidates.push(`https://freewebnovel.com/book/${novelSlug}/${chSlug}.html`);
          candidates.push(`https://lightnovelpub.me/book/${novelSlug}/${chSlug}`);
        }
        if (chNum) {
          candidates.push(`https://lightnovelpub.me/book/${novelSlug}/chapter-${chNum}`);
        }
      }

      // De-duplicate candidates while preserving order
      const uniqueCandidates = Array.from(new Set(candidates));

      let paragraphs: string[] = [];

      for (const targetUrl of uniqueCandidates) {
        try {
          const html = (await (cloudscraper as any)({
            method: 'GET',
            url: targetUrl,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': targetUrl.includes('freewebnovel.com') ? 'https://freewebnovel.com/' : 'https://lightnovelpub.me/'
            }
          })) as string;

          if (html && !html.includes('Just a moment') && !html.includes('Attention Required')) {
            const $ = cheerio.load(html);
            $('#chapter-container p, .chapter-content p, #chapter-content p, .reading-content p, .content-inner p, .content p, article p, #article p, .txt p, .chr-c p, #chr-content p, .chapter-body p, .text-content p').each((_, el) => {
              const text = $(el).text().trim();
              if (text && text.length > 1 && !text.includes('lightnovelpub.me') && !text.includes('freewebnovel.com') && !text.includes('Read novel online free')) {
                paragraphs.push(text);
              }
            });

            if (paragraphs.length === 0) {
              const containerText = $('#chapter-container, .chapter-content, #chapter-content, .reading-content, .content, #article, .txt, .chr-c, #chr-content, .chapter-body').text().trim();
              if (containerText) {
                containerText.split(/\n+/).forEach(line => {
                  const l = line.trim();
                  if (l.length > 1 && !l.includes('lightnovelpub.me') && !l.includes('freewebnovel.com')) paragraphs.push(l);
                });
              }
            }

            if (paragraphs.length > 0) break;
          }
        } catch (err: any) {
          // Quiet log
        }
      }

      // If still empty, attempt stealth puppeteer on the original URL and primary mirrors
      if (paragraphs.length === 0) {
        for (const pupUrl of uniqueCandidates.slice(0, 2)) {
          try {
            const pupHtml = await fetchWithPuppeteer(pupUrl);
            if (pupHtml) {
              const $ = cheerio.load(pupHtml);
              $('#chapter-container p, .chapter-content p, #chapter-content p, .reading-content p, .content-inner p, .content p, article p, #article p, .txt p, .chr-c p, #chr-content p, .chapter-body p, .text-content p').each((_, el) => {
                const text = $(el).text().trim();
                if (text && text.length > 1 && !text.includes('lightnovelpub.me') && !text.includes('freewebnovel.com')) {
                  paragraphs.push(text);
                }
              });
              if (paragraphs.length > 0) break;
            }
          } catch (pupErr) {
            // Quiet log
          }
        }
      }

      if (paragraphs.length > 0) {
        return res.json({
          success: true,
          paragraphs
        });
      }

      return res.status(200).json({
        success: false,
        error: 'لم يتم العثور على محتوى الفصل. يرجى تجربة فصل آخر أو التحقق من توفر المصدر.',
        paragraphs: []
      });
    } catch (err: any) {
      console.error('[LightNovelPub Chapter Route] Error:', err?.message?.slice(0, 100) || err);
      return res.status(500).json({ success: false, error: 'Failed to load chapter content' });
    }
  });

  // Galaxy Novels Session & Decryption Helper
  let galaxySessionCache: {
    sid: string;
    expiresAt: number;
    transportKey: any;
    proofKey: any;
    cookie?: string;
  } | null = null;

  function toB64u(bytes: Uint8Array): string {
    return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function parseB64u(str: string): Uint8Array {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  async function getGalaxySession(refererUrl: string, userCookie?: string) {
    if (galaxySessionCache && galaxySessionCache.expiresAt > Date.now() + 60000) {
      return galaxySessionCache;
    }

    const { webcrypto } = await import('crypto');
    const cryptoSubtle = (webcrypto as any)?.subtle || globalThis.crypto.subtle;
    const encoder = new TextEncoder();

    const pair = await cryptoSubtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const rawClientPub = await cryptoSubtle.exportKey('raw', pair.publicKey);
    const clientPubB64u = toB64u(new Uint8Array(rawClientPub));

    const cookies: Record<string, string> = {
      'wor_reader_js': '1'
    };
    if (userCookie) {
      userCookie.split(';').forEach(c => {
        const [k, v] = c.trim().split('=');
        if (k && v) cookies[k] = v;
      });
    }

    const sessionRes = await fetch('https://galaxynovels.com/wp-json/wor-reader/v1/reader-runtime/session', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'X-Wor-Reader-Runtime': '1',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': refererUrl,
        'Cookie': Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ')
      },
      body: JSON.stringify({ client_public_key: clientPubB64u })
    });

    const sessionSetCookie = sessionRes.headers.get('set-cookie');
    if (sessionSetCookie) {
      sessionSetCookie.split(/,(?=[a-zA-Z0-9_\-]+=[^;]+)/).forEach(part => {
        const match = part.trim().match(/^([^=]+)=([^;]*)/);
        if (match) cookies[match[1]] = match[2];
      });
    }

    const sessionData = await sessionRes.json();
    if (!sessionData || !sessionData.sid || !sessionData.crypto) {
      throw new Error(sessionData?.message || 'Failed to initialize Galaxy Novels reader session');
    }

    cookies['wor_reader_runtime_sid'] = String(sessionData.sid);
    cookies['wor_reader_js'] = '1';

    const cr = sessionData.crypto;
    const serverPub = await cryptoSubtle.importKey('raw', parseB64u(cr.server_public_key), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = await cryptoSubtle.deriveBits({ name: 'ECDH', public: serverPub }, pair.privateKey, 256);
    const hkdf = await cryptoSubtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);

    const salt = parseB64u(cr.salt);
    const keyId = String(cr.key_id);

    const transportKey = await cryptoSubtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: salt, info: encoder.encode('GalaxyNovels Offline Transport v1|' + keyId) },
      hkdf,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const proofKey = await cryptoSubtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: salt, info: encoder.encode('GalaxyNovels Offline Proof v1|' + keyId) },
      hkdf,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign']
    );

    const expiresAt = Date.now() + Math.max(60000, Number(sessionData.expires_in || 3600) * 1000);
    galaxySessionCache = {
      sid: String(sessionData.sid),
      expiresAt,
      transportKey,
      proofKey,
      cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    };

    return galaxySessionCache;
  }

  // Dedicated endpoint for Galaxy Novels reader runtime decryption
  app.post('/api/galaxynovels/chapter', async (req, res) => {
    try {
      const { url, chapter_id, cookie } = req.body;
      if (!url && !chapter_id) {
        return res.status(400).json({ error: 'url or chapter_id is required' });
      }

      let chapterPageUrl = url || `https://galaxynovels.com/?p=${chapter_id}`;
      const userCookie = sanitizeCookie(cookie || (req.headers['x-proxy-cookie'] as string) || '');

      const { webcrypto } = await import('crypto');
      const cryptoSubtle = (webcrypto as any)?.subtle || globalThis.crypto.subtle;
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();

      let targetChapterId = Number(chapter_id || 0);

      // Fetch page if chapter_id or runtime details are not provided directly
      let pageRes = await fetch(chapterPageUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Referer': 'https://galaxynovels.com/',
          'Cookie': userCookie ? `wor_reader_js=1; ${userCookie}` : 'wor_reader_js=1'
        }
      });
      let html = await pageRes.text();
      let $ = cheerio.load(html);

      const runtimeEl = $('[data-wor-runtime-chapter]');
      if (runtimeEl.length > 0) {
        targetChapterId = Number(runtimeEl.attr('data-wor-runtime-chapter') || targetChapterId);
      }

      // If chapter id was not found (e.g. 404 or incomplete slug), resolve it through novel manifest
      if (!targetChapterId) {
        const novelMatch = chapterPageUrl.match(/(https:\/\/galaxynovels\.com\/novel\/[^\/]+)/);
        const chapterNumMatch = chapterPageUrl.match(/chapter-(\d+)/i);
        if (novelMatch) {
          try {
            const novelUrl = novelMatch[1] + '/';
            const nRes = await fetch(novelUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' }
            });
            const nHtml = await nRes.text();
            const n$ = cheerio.load(nHtml);
            const manifestUrl = n$('.wor-novel-chapters-wrap').attr('data-manifest-url') ||
              `https://galaxynovels.com/wp-content/uploads/wor-reader-cache/chapters/manifest/novel-${n$('.wor-single-novel-page').attr('data-novel-id') || ''}.json`;

            if (manifestUrl && !manifestUrl.endsWith('novel-.json')) {
              const mRes = await fetch(manifestUrl, {
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' }
              });
              const mData = await mRes.json();
              const packUrl = mData.pack_url || mData.legacy_url;
              if (packUrl) {
                const pRes = await fetch(packUrl, {
                  headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' }
                });
                const pData = await pRes.json();
                const targetNum = chapterNumMatch ? chapterNumMatch[1] : '';
                const foundCh = (pData.chapters || []).find((c: any) => String(c.number) === targetNum || String(c.position) === targetNum);
                if (foundCh && foundCh.id) {
                  targetChapterId = Number(foundCh.id);
                  if (foundCh.url) {
                    chapterPageUrl = foundCh.url;
                  }
                }
              }
            }
          } catch (resErr) {
            console.warn('Galaxy Novels slug resolution warning:', resErr);
          }
        }
      }

      if (!targetChapterId) {
        // Fallback to static HTML paragraph parsing if not using the new runtime
        const fallbackParagraphs: string[] = [];
        $('.wor-reading-page p, .entry-content p, .chapter-content p, article p').each((_, el) => {
          const parent = $(el).parents();
          // Filter out modals, docks, tooltips, comments
          if (
            parent.is('.wor-reader-dock, .wor-reader-dock__panel, .wor-comments-section, .wor-comments-panel, .wor-reader-continuous-modal, .wor-reader-words-sheet, .wor-offline-download-modal, .wor-auth-modal, .wor-chapter-report-modal, .wor-js-required')
          ) {
            return;
          }
          const t = $(el).text().trim();
          if (t && t.length > 5 && !t.includes('galaxynovels.com') && !t.includes('مجرة الروايات') && !t.includes('إذنًا عامًا')) {
            fallbackParagraphs.push(t);
          }
        });

        if (fallbackParagraphs.length > 0) {
          return res.json({ success: true, paragraphs: fallbackParagraphs });
        }
      }

      // Helper to do unlock attempt
      async function attemptUnlock(forceFreshSession = false) {
        if (forceFreshSession) {
          galaxySessionCache = null;
        }
        const session = await getGalaxySession(chapterPageUrl, userCookie);

        const cryptoObj = (webcrypto as any) || globalThis.crypto;
        const nonceBytes = new Uint8Array(18);
        if (cryptoObj.getRandomValues) {
          cryptoObj.getRandomValues(nonceBytes);
        } else {
          const { randomBytes } = await import('crypto');
          nonceBytes.set(randomBytes(18));
        }
        const nonce = toB64u(nonceBytes);

        const message = `reader-unlock|${session.sid}|${targetChapterId}|${nonce}`;
        const sig = await cryptoSubtle.sign('HMAC', session.proofKey, encoder.encode(message));
        const proof = toB64u(new Uint8Array(sig));

        const effectiveCookie = [session.cookie, userCookie, 'wor_reader_js=1'].filter(Boolean).join('; ');

        const unlockRes = await fetch('https://galaxynovels.com/wp-json/wor-reader/v1/reader-runtime/unlock', {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'X-Wor-Reader-Runtime': '1',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Referer': chapterPageUrl,
            'Cookie': effectiveCookie
          },
          body: JSON.stringify({
            sid: session.sid,
            chapter_id: targetChapterId,
            nonce: nonce,
            proof: proof
          })
        });

        const unlockData = await unlockRes.json();
        return { unlockRes, unlockData, session, effectiveCookie };
      }

      let { unlockRes, unlockData, session, effectiveCookie } = await attemptUnlock(false);

      if (!unlockData.ok || !unlockData.key) {
        if (unlockData.code === 'wor_runtime_session' || unlockRes.status === 401 || unlockData.message === 'أكمل التحقق.') {
          // Retry once with a freshly created session
          const retryResult = await attemptUnlock(true);
          unlockRes = retryResult.unlockRes;
          unlockData = retryResult.unlockData;
          session = retryResult.session;
          effectiveCookie = retryResult.effectiveCookie;
        }
      }

      if (!unlockData.ok || !unlockData.key) {
        throw new Error(unlockData.message || 'Failed to unlock chapter runtime payload');
      }

      // Decrypt AES content key
      const rawKeyBuf = await cryptoSubtle.decrypt(
        { name: 'AES-GCM', iv: parseB64u(unlockData.key.iv), additionalData: encoder.encode(String(unlockData.key_aad || '')), tagLength: 128 },
        session.transportKey,
        parseB64u(unlockData.key.data)
      );

      const contentKey = await cryptoSubtle.importKey('raw', rawKeyBuf, { name: 'AES-GCM' }, false, ['decrypt']);

      // Fetch Payload
      const payloadRes = await fetch(unlockData.payload_url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          'Referer': chapterPageUrl,
          'Cookie': effectiveCookie
        }
      });
      const payload = await payloadRes.json();

      // Decrypt Chapter HTML
      const plainBuf = await cryptoSubtle.decrypt(
        { name: 'AES-GCM', iv: parseB64u(payload.iv), additionalData: encoder.encode(String(payload.aad || unlockData.payload_aad || '')), tagLength: 128 },
        contentKey,
        parseB64u(payload.data)
      );

      const chapterHtml = decoder.decode(new Uint8Array(plainBuf));
      const ch$ = cheerio.load(chapterHtml);
      const paragraphs: string[] = [];

      ch$('p').each((_, el) => {
        const t = ch$(el).text().trim();
        if (t && t.length > 1) {
          paragraphs.push(t);
        }
      });

      if (paragraphs.length === 0) {
        const fullText = ch$.text().trim();
        if (fullText) {
          fullText.split(/\n+/).forEach(line => {
            const l = line.trim();
            if (l.length > 1) paragraphs.push(l);
          });
        }
      }

      return res.json({
        success: true,
        chapter_id: targetChapterId,
        paragraphs
      });
    } catch (err: any) {
      console.error('[Galaxy Novels Chapter Handler] Error:', err.message);
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/anime/resolve', async (req, res) => {
    try {
      const { episodeUrl, epId, token } = req.body || {};
      if (!episodeUrl || !epId || !token) {
        return res.status(400).json({ success: false, error: 'episodeUrl, epId, and token are required' });
      }

      const parsedEp = new URL(String(episodeUrl));
      const canonicalEpUrl = `https://animee4up.com${parsedEp.pathname}`;
      const resolveTarget = `https://4j.qmeh2db.shop${parsedEp.pathname}?a4sl_media=1`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const upstreamRes = await fetch(resolveTarget, {
        method: 'POST',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://animee4up.com',
          'Referer': canonicalEpUrl
        },
        body: new URLSearchParams({
          ep: String(epId),
          kind: 'watch',
          id: String(token)
        }).toString(),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!upstreamRes.ok) {
        const errBody = await upstreamRes.text().catch(() => '');
        return res.status(upstreamRes.status).json({
          success: false,
          error: `Upstream returned ${upstreamRes.status}: ${errBody.slice(0, 120)}`
        });
      }

      const data = await upstreamRes.json();
      if (!data || !data.play) {
        return res.status(404).json({ success: false, error: 'Missing play URL' });
      }

      return res.json({ success: true, play: data.play });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to resolve watch server' });
    }
  });

  app.post('/api/anime/resolve-download', async (req, res) => {
    try {
      const { episodeUrl, epId, token } = req.body || {};
      if (!episodeUrl || !epId || !token) {
        return res.status(400).json({ success: false, error: 'episodeUrl, epId, and token are required' });
      }

      const parsedEp = new URL(String(episodeUrl));
      const canonicalEpUrl = `https://animee4up.com${parsedEp.pathname}`;
      let currentUrl = `https://4j.qmeh2db.shop${parsedEp.pathname}?a4sl_media=1`;
      let method: 'POST' | 'GET' = 'POST';
      const formBody = new URLSearchParams({
        ep: String(epId),
        kind: 'download',
        id: String(token)
      }).toString();

      const mirrorHostRegex = /(?:animee4up|anime4up|qmeh2db|qqv2tio)/i;

      for (let hop = 0; hop < 6; hop++) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        const upstreamRes = await fetch(currentUrl, {
          method,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/html;q=0.9, */*;q=0.8',
            ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
            'Origin': 'https://animee4up.com',
            'Referer': canonicalEpUrl
          },
          body: method === 'POST' ? formBody : undefined,
          redirect: 'manual',
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
          const location = upstreamRes.headers.get('location');
          if (!location) {
            return res.status(404).json({ success: false, error: 'Empty redirect location' });
          }
          const absoluteTarget = new URL(location, currentUrl).href;
          const targetHost = new URL(absoluteTarget).hostname;
          if (!mirrorHostRegex.test(targetHost)) {
            return res.json({ success: true, url: absoluteTarget });
          }
          currentUrl = absoluteTarget;
          method = (upstreamRes.status === 307 || upstreamRes.status === 308) ? method : 'GET';
          continue;
        }

        if (!upstreamRes.ok) {
          const errText = await upstreamRes.text().catch(() => '');
          return res.status(upstreamRes.status).json({
            success: false,
            error: `Upstream returned ${upstreamRes.status}: ${errText.slice(0, 120)}`
          });
        }

        const contentType = upstreamRes.headers.get('content-type') || '';
        const textBody = await upstreamRes.text().catch(() => '');

        if (contentType.includes('json')) {
          try {
            const parsed = JSON.parse(textBody);
            const candidate = parsed?.download || parsed?.url || parsed?.link || parsed?.play || parsed?.redirect;
            if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) {
              return res.json({ success: true, url: candidate });
            }
          } catch {}
        }

        const metaRefresh = textBody.match(/<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'\s>]+)/i)?.[1];
        if (metaRefresh && /^https?:\/\//i.test(metaRefresh)) {
          return res.json({ success: true, url: metaRefresh });
        }

        const jsLocation = textBody.match(/(?:window\.)?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"']+)["']/i)?.[1];
        if (jsLocation) {
          return res.json({ success: true, url: jsLocation });
        }

        break;
      }

      return res.status(404).json({ success: false, error: 'Missing download URL' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to resolve download link' });
    }
  });

  app.get('/api/anime/embed-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      return res.status(400).send('Missing embed url');
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).send('Invalid embed url');
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return res.status(400).send('Unsupported protocol');
    }

    const ALLOWED_ANIME_EMBED_HOST_RX =
      /(?:^|\.)(?:animee4up\.com|anime4up\.[a-z]+|qmeh2db\.shop|qqv2tio\.shop|fbpue2d\.shop|friwduh\.shop|eyshq\.com|q4m8e7f\.shop|q9k3a2g\.shop|r46woqy\.shop|rvi65xb\.shop|s4djq44\.shop|si76d4j\.shop|swt3ir4\.shop|sxszrr4\.shop|sy462wn\.shop)$/i;

    if (!ALLOWED_ANIME_EMBED_HOST_RX.test(parsed.hostname)) {
      return res.status(403).send('Host not allowed');
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      const upstreamRes = await fetch(parsed.href, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
          'Referer': 'https://4k.qqv2tio.shop/',
          'Origin': 'https://4k.qqv2tio.shop'
        },
        redirect: 'follow',
        signal: controller.signal
      });
      clearTimeout(timeout);

      const contentType = upstreamRes.headers.get('content-type') || 'text/html; charset=utf-8';
      const body = await upstreamRes.text();

      if (!upstreamRes.ok || isCloudflareResponse(body)) {
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#070507;color:#f7f1eb;font-family:system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}p{color:#bba698;font-size:13px;line-height:1.7;margin:0}</style></head><body><p>تعذر تشغيل هذا السيرفر حالياً (${upstreamRes.status}). يرجى اختيار سيرفر آخر من قائمة السيرفرات.</p></body></html>`);
      }

      if (contentType.includes('html') || body.trimStart().startsWith('<')) {
        const finalOrigin = new URL(upstreamRes.url || parsed.href).origin;
        let sanitizedHtml = body
          .replace(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>/gi, '')
          .replace(/<base[^>]*>/gi, '')
          .replace(/const\s+encodedAdCode\s*=\s*["'][^"']*["']\s*;/g, 'const encodedAdCode = "";')
          .replace(/<head([^>]*)>/i, `<head$1><base href="${finalOrigin}/">`);

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(sanitizedHtml);
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(body);
    } catch (err: any) {
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#070507;color:#f7f1eb;font-family:system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}p{color:#bba698;font-size:13px;line-height:1.7;margin:0}</style></head><body><p>حدث خطأ أثناء الاتصال بهذا السيرفر. يرجى تجربة سيرفر آخر من القائمة.</p></body></html>`);
    }
  });

  app.all('/api/proxy', async (req, res) => {
    let targetUrl = req.query.url as string;
    if (!targetUrl) {
      return res.status(400).json({ error: 'URL is required' });
    }

    // 1. Un-nest any nested or recursive /api/proxy calls
    let unwrapCount = 0;
    while (targetUrl && (targetUrl.includes('/api/proxy') || targetUrl.includes('%2Fapi%2Fproxy')) && unwrapCount < 5) {
      unwrapCount++;
      const match = targetUrl.match(/(?:\/api\/proxy|%2Fapi%2Fproxy)(?:\?url=|%3Furl%3D)(.+)$/i);
      if (match) {
        try {
          targetUrl = decodeURIComponent(match[1]);
        } catch {
          targetUrl = match[1];
          break;
        }
      } else {
        break;
      }
    }

    // 2. Decode double-encoded or percentage-encoded URLs/protocols
    let decodeCount = 0;
    while (targetUrl && (targetUrl.includes('%3A') || targetUrl.includes('%2F') || targetUrl.includes('%25') || targetUrl.startsWith('http%3A') || targetUrl.startsWith('https%3A')) && decodeCount < 5) {
      decodeCount++;
      try {
        const decoded = decodeURIComponent(targetUrl);
        if (decoded === targetUrl) break;
        targetUrl = decoded;
      } catch {
        break;
      }
    }

    // Fix malformed URLs containing "NaN" (common in some scrapers when source API is buggy)
    if (targetUrl.includes('NaN')) {
      console.warn(`[Proxy] Detected malformed URL with NaN: ${targetUrl}`);
      targetUrl = targetUrl.replace(/NaN[0-9]*[^/]*\/?/, '');
      console.log(`[Proxy] Cleaned URL: ${targetUrl}`);
    }

    targetUrl = targetUrl.trim();

    // 3. Handle relative or protocol-relative URLs
    if (targetUrl.startsWith('//')) {
      targetUrl = 'https:' + targetUrl;
    } else if (targetUrl.startsWith('/uploads/') || targetUrl.startsWith('/storage/')) {
      targetUrl = `https://api-test.novel-index.com${targetUrl}`;
    } else if (targetUrl.startsWith('/')) {
      targetUrl = `https://www.novel-index.com${targetUrl}`;
    } else if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      if (targetUrl.includes('.')) {
        targetUrl = 'https://' + targetUrl;
      }
    }

    // Robust URL normalization to prevent TypeError [ERR_UNESCAPED_CHARACTERS]
    try {
      targetUrl = encodeURI(decodeURI(targetUrl));
    } catch {
      try {
        targetUrl = encodeURI(targetUrl);
      } catch {}
    }

    // NovelLunar URL normalization
    if (targetUrl.includes("novellunar.com/novels") || targetUrl.includes("novellunar.com/latest")) {
      targetUrl = targetUrl.replace("novellunar.com/novels", "novellunar.com/library").replace("novellunar.com/latest", "novellunar.com/library");
      console.log(`[Proxy] Rewrote novellunar.com to library: ${targetUrl}`);
    }

    // Convert Faloo search query from UTF-8 to GBK
    if (targetUrl.includes('wap.faloo.com/search')) {
      try {
        const parsed = new URL(targetUrl);
        const k = parsed.searchParams.get('k');
        if (k) {
          const buf = iconv.encode(k, 'gbk');
          const gbkQuery = Array.from(buf).map(b => '%' + b.toString(16).toUpperCase()).join('');
          targetUrl = `https://wap.faloo.com/search_0_1.html?k=${gbkQuery}`;
          console.log(`[Proxy] Converted Faloo search query to GBK: ${targetUrl}`);
        }
      } catch (e) {
        console.warn('[Proxy] Failed to convert Faloo search query to GBK:', e);
      }
    }

    console.log(`[Proxy] Fetching: ${targetUrl}`);

    const isAppProxyClient = req.headers['x-proxy-client'] === '1';
    const hasCustomCookie = Boolean(req.headers['x-proxy-cookie']);
    let targetHostname = '';
    try {
      targetHostname = new URL(targetUrl).hostname;
    } catch {}

    const sendUpstreamFailure = (statusCode: number, message: string, htmlBody?: string) => {
      if (isAppProxyClient) {
        res.setHeader('X-Proxy-Upstream-Status', String(statusCode));
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.status(200).json({
          proxyBlocked: true,
          status: statusCode,
          error: message
        });
      }
      if (htmlBody && !targetUrl.includes('.json') && !targetUrl.includes('wp-json') && !targetUrl.includes('/api/')) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(statusCode).send(htmlBody);
      }
      return res.status(statusCode).json({ error: message });
    };

    const proxyCacheKey = (req.method === 'POST' && req.body)
      ? `${targetUrl}::${typeof req.body === 'string' ? req.body : JSON.stringify(req.body)}`
      : targetUrl;

    const bypassCache =
      req.headers['x-proxy-bypass-cache'] === '1' ||
      req.query.fresh === '1' ||
      req.query.fresh === 'true';

    // Check proxy memory cache first unless live refresh bypass is requested (never serve cached Cloudflare pages)
    const cachedProxy = bypassCache ? undefined : getFromProxyCache(proxyCacheKey);
    if (cachedProxy) {
      if (typeof cachedProxy.body === 'string' && isCloudflareResponse(cachedProxy.body)) {
        proxyMemoryCache.delete(proxyCacheKey);
      } else {
        res.setHeader('Content-Type', cachedProxy.contentType);
        res.setHeader('X-Proxy-Cache', 'HIT');
        return res.send(cachedProxy.body);
      }
    }

    const isWtrLabGet =
      (targetUrl.includes('wtr-lab.com') || targetUrl.includes('wtr--lab-com.translate.goog')) &&
      (!req.method || req.method === 'GET');

    // Route WTR-Lab GET requests & cover images (img.wtr-lab.com) through translate.goog relay first
    if (isWtrLabGet && !hasCustomCookie) {
      try {
        const relayUrl = targetUrl.includes('.translate.goog')
          ? targetUrl
          : toTranslateGoogUrl(targetUrl, 'zh-CN', 'en');
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        const relayRes = await fetch(relayUrl, {
          headers: {
            'User-Agent': (req.headers['x-proxy-user-agent'] as string) || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': targetUrl.includes('/api/') ? 'application/json, text/plain, */*' : 'text/html,application/xhtml+xml,image/avif,image/webp,image/png,*/*;q=0.8'
          },
          signal: ctrl.signal
        });
        clearTimeout(timer);

        const cType = relayRes.headers.get('content-type') || '';
        const isImage =
          cType.includes('image/') ||
          targetUrl.includes('img.wtr-lab.com') ||
          targetUrl.match(/\.(jpeg|jpg|gif|png|webp|avif)(?:\?|$)/i) != null;

        if (relayRes.ok && isImage) {
          const buf = Buffer.from(await relayRes.arrayBuffer());
          const finalType = cType.includes('image/') ? cType : (targetUrl.includes('.webp') ? 'image/webp' : targetUrl.includes('.png') ? 'image/png' : 'image/jpeg');
          res.setHeader('Content-Type', finalType);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          setInProxyCache(proxyCacheKey, buf, finalType, 1000 * 60 * 60);
          return res.send(buf);
        }

        if (relayRes.ok) {
          const text = await relayRes.text();
          if (!isCloudflareResponse(text)) {
            const outType = targetUrl.includes('/api/') || text.trim().startsWith('{')
              ? 'application/json; charset=utf-8'
              : 'text/html; charset=utf-8';
            res.setHeader('Content-Type', outType);
            setInProxyCache(proxyCacheKey, text, outType, 1000 * 60 * 30);
            return res.send(text);
          }
        }
      } catch (relayErr: any) {
        console.warn(`[Proxy] WTR-Lab relay warning for ${targetUrl}: ${formatProxyErrorNote(relayErr)}`);
      }
    }

    if (!hasCustomCookie && !isWtrLabGet && targetHostname && isHostWafBlocked(targetHostname)) {
      return sendUpstreamFailure(
        403,
        `المصدر (${targetHostname}) محمي حالياً بواسطة جدار حماية Cloudflare (403). يمكنك إدخال كوكي التخطي من إعدادات المصدر.`
      );
    }

    if (req.headers['x-use-puppeteer'] === 'true') {
      try {
        console.log(`[Proxy] Forced Puppeteer for: ${targetUrl}`);
        const html = await fetchWithPuppeteer(targetUrl);
        if (isCloudflareResponse(html)) {
          if (!hasCustomCookie && !targetUrl.includes('wtr-lab.com') && targetHostname && isCloudflareHardBlock(html)) {
            markHostWafBlocked(targetHostname);
          }
          return sendUpstreamFailure(403, `تعذر تخطي حماية Cloudflare للموقع (${targetHostname || targetUrl}).`, html);
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(html);
      } catch (err: any) {
        console.warn(`[Proxy] Forced Puppeteer failed for ${targetUrl}: ${formatProxyErrorNote(err)}`);
        return sendUpstreamFailure(500, 'تعذر تخطي حماية الموقع عبر المتصفح الخفي.');
      }
    }

    if (targetUrl.includes('freewebnovel.com') || targetUrl.includes('cimalight.co') || targetUrl.includes('galaxynovels.com') || targetUrl.includes('kolnovel.com') || targetUrl.includes('nightnovelapp.tech') || targetUrl.includes('wtr-lab.com') || targetUrl.includes('lightnovelpub.me') || targetUrl.includes('novelping.com')) {
      try {
        console.log(`[Proxy] Using cloudscraper for: ${targetUrl}`);
        const isImage = targetUrl.match(/\.(jpeg|jpg|gif|png|webp|avif)(?:\?|$)/i) != null;
        const referer = targetUrl.includes('cimalight.co') ? 'https://r.cimalight.co/' : 
                        targetUrl.includes('galaxynovels.com') ? 'https://galaxynovels.com/' :
                        targetUrl.includes('kolnovel.com') ? 'https://kolnovel.com/' :
                        targetUrl.includes('nightnovelapp.tech') ? 'https://nightnovelapp.tech/' :
                        targetUrl.includes('wtr-lab.com') ? 'https://wtr-lab.com/' :
                        targetUrl.includes('lightnovelpub.me') ? 'https://lightnovelpub.me/' :
                        targetUrl.includes('novelping.com') ? 'https://novelping.com/' :
                        'https://freewebnovel.com/';
        
        if (isImage) {
          const options: any = {
            method: 'GET',
            url: targetUrl,
            encoding: null,
            headers: {
              'User-Agent': (req.headers['x-proxy-user-agent'] as string) || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': referer
            }
          };
          if (req.headers['x-proxy-cookie']) {
            options.headers['Cookie'] = sanitizeCookie(req.headers['x-proxy-cookie'] as string);
          }
          const buffer = await cloudscraper(options);
          const imgType = targetUrl.includes('.webp') ? 'image/webp' : targetUrl.includes('.png') ? 'image/png' : 'image/jpeg';
          res.setHeader('Content-Type', imgType);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          setInProxyCache(proxyCacheKey, buffer, imgType, 1000 * 60 * 60); // 1 hr
          return res.send(buffer);
        } else {
          let html = '';

          // 1. Specialized handling for Galaxy Novels
          if (targetUrl.includes('galaxynovels.com')) {
            await throttleGalaxyRequest();

            const galaxyHeaders: Record<string, string> = {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
              'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
              'Referer': referer,
              'sec-ch-ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
              'sec-ch-ua-mobile': '?0',
              'sec-ch-ua-platform': '"Windows"',
              'sec-fetch-dest': 'document',
              'sec-fetch-mode': 'navigate',
              'sec-fetch-site': 'same-origin',
              'sec-fetch-user': '?1',
              'upgrade-insecure-requests': '1'
            };

            if (req.headers['x-proxy-cookie']) {
              galaxyHeaders['Cookie'] = sanitizeCookie(req.headers['x-proxy-cookie'] as string);
            } else if (cachedGalaxyCookies) {
              galaxyHeaders['Cookie'] = cachedGalaxyCookies;
            }

            try {
              let directRes = await fetch(targetUrl, { headers: galaxyHeaders });
              if (directRes.status === 429) {
                await new Promise(r => setTimeout(r, 1500));
                directRes = await fetch(targetUrl, { headers: galaxyHeaders });
              }

              if (directRes.ok) {
                const text = await directRes.text();
                if (!isCloudflareResponse(text)) {
                  html = text;
                }
              }
            } catch (galaxyErr) {
              console.warn(`[Proxy] Direct fetch for Galaxy Novels failed:`, formatProxyErrorNote(galaxyErr));
            }
          }

          // 2. Standard Cloudscraper for all sources or fallback
          if (!html) {
            const userAgent = (req.headers['x-proxy-user-agent'] as string) || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
            const options: any = {
              method: req.method || 'GET',
              url: targetUrl,
              headers: {
                'User-Agent': userAgent,
                'Referer': referer
              }
            };
            if (req.method === 'POST' && req.body) {
              if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
                options.form = req.body;
              } else {
                options.body = req.body;
              }
            }
            if (req.headers['x-proxy-cookie']) {
              options.headers['Cookie'] = sanitizeCookie(req.headers['x-proxy-cookie'] as string);
            } else if (targetUrl.includes('galaxynovels.com') && cachedGalaxyCookies) {
              options.headers['Cookie'] = cachedGalaxyCookies;
            }
            
            try {
              html = await cloudscraper(options);
            } catch (csErr: any) {
              const isRateLimit = csErr.statusCode === 429 || (csErr.message && (csErr.message.includes('429') || csErr.message.includes('1015')));
              const isChallengeError = csErr.message && csErr.message.includes('jschl_vc');

              if (isChallengeError) {
                  console.log(`[Proxy] Detected challenge extraction on ${targetUrl}, switching to Puppeteer...`);
                  try {
                      html = await fetchWithPuppeteer(targetUrl);
                  } catch (pupErr) {
                      console.warn(`[Proxy] Puppeteer fallback skipped for ${targetUrl}: ${formatProxyErrorNote(pupErr)}`);
                  }
              } else if (isRateLimit) {
                console.log(`[Proxy] Detected 429/1015 on ${targetUrl}, waiting 1.5s before retry...`);
                await new Promise(r => setTimeout(r, 1500));
                try {
                  html = await cloudscraper(options);
                } catch (retryErr: any) {
                  csErr = retryErr;
                }
              }

              if (!html) {
                if (targetUrl.includes('kolnovel.com') || targetUrl.includes('nightnovelapp.tech') || targetUrl.includes('galaxynovels.com') || targetUrl.includes('lightnovelpub.me') || targetUrl.includes('novelping.com')) {
                  console.log(`[Proxy] Cloudscraper fallback with standard fetch for: ${targetUrl}`);
                  
                  const fetchHeaders: Record<string, string> = {
                    'User-Agent': userAgent,
                    'Referer': referer,
                    'Accept': 'application/json,text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8'
                  };
                  
                  if (req.headers['x-proxy-cookie']) {
                    fetchHeaders['Cookie'] = sanitizeCookie(req.headers['x-proxy-cookie'] as string);
                  } else if (targetUrl.includes('galaxynovels.com') && cachedGalaxyCookies) {
                    fetchHeaders['Cookie'] = cachedGalaxyCookies;
                  }

                  const directRes = await fetch(targetUrl, { 
                    method: req.method || 'GET',
                    headers: fetchHeaders,
                    body: req.method === 'POST' && req.body ? (typeof req.body === 'object' ? new URLSearchParams(req.body as any).toString() : req.body) : undefined
                  });
                  if (directRes.ok) {
                    html = await directRes.text();
                  } else {
                    throw csErr;
                  }
                } else {
                  throw csErr;
                }
              }
            }
          }
          
          if (html && isCloudflareResponse(html)) {
            if (isCloudflareHardBlock(html) && !hasCustomCookie) {
              if (targetHostname && !targetHostname.includes('wtr-lab.com')) markHostWafBlocked(targetHostname);
              return sendUpstreamFailure(
                403,
                `المصدر (${targetHostname || targetUrl}) محمي حالياً بواسطة Cloudflare (403).`,
                html
              );
            }

            console.log(`[Proxy] Detected Cloudflare challenge for ${targetUrl}. Attempting Stealth Puppeteer fallback...`);
            try {
               html = await fetchWithPuppeteer(targetUrl);

               if (isCloudflareResponse(html)) {
                 if (!hasCustomCookie && targetHostname && !targetHostname.includes('wtr-lab.com') && isCloudflareHardBlock(html)) {
                   markHostWafBlocked(targetHostname);
                 }
                 return sendUpstreamFailure(
                   403,
                   `تعذر تجاوز حماية Cloudflare للموقع (${targetHostname || targetUrl}).`,
                   html
                 );
               }
               
               if (targetUrl.includes('.json') || targetUrl.includes('wp-json') || targetUrl.includes('/api/')) {
                  try {
                    const cleanJson = html.replace(/<[^>]+>/g, '').trim();
                    const jsonObj = JSON.parse(cleanJson);
                    res.setHeader('Content-Type', 'application/json; charset=utf-8');
                    setInProxyCache(proxyCacheKey, JSON.stringify(jsonObj), 'application/json; charset=utf-8');
                    return res.status(200).json(jsonObj);
                  } catch {
                    // Fallthrough to standard text response
                  }
               }
            } catch (pupErr) {
               console.warn(`[Proxy] Puppeteer fallback failed for ${targetUrl}: ${formatProxyErrorNote(pupErr)}`);
               return sendUpstreamFailure(403, `تعذر تجاوز حماية Cloudflare للموقع (${targetHostname || targetUrl}).`);
            }
          }
          
          const contentType = (targetUrl.includes('.json') || targetUrl.includes('wp-json') || targetUrl.includes('/api/')) 
            ? 'application/json; charset=utf-8' 
            : 'text/html; charset=utf-8';
            
          res.setHeader('Content-Type', contentType);
          setInProxyCache(proxyCacheKey, html, contentType, 1000 * 60 * 30); // 30 mins
          return res.send(html);
        }
      } catch (err: any) {
        const rawBody =
          (typeof err?.response?.body === 'string' && err.response.body) ||
          (typeof err?.error === 'string' && err.error) ||
          (typeof err?.cause === 'string' && err.cause) ||
          (typeof err?.message === 'string' ? err.message : '');

        console.log(`[Proxy] Cloudscraper fallback for ${targetUrl}: ${formatProxyErrorNote(err)}`);

        const hardBlocked = isCloudflareHardBlock(rawBody);
        const isChallenge = isCloudflareChallenge(rawBody);

        if (hardBlocked && !hasCustomCookie) {
          if (targetHostname && !targetHostname.includes('wtr-lab.com')) markHostWafBlocked(targetHostname);
          return sendUpstreamFailure(
            err?.statusCode || 403,
            `المصدر (${targetHostname || targetUrl}) محمي حالياً بواسطة Cloudflare (403).`,
            rawBody
          );
        }

        const shouldTryPuppeteer =
          !hardBlocked &&
          (isChallenge ||
            err?.statusCode === 503 ||
            err?.statusCode === 429 ||
            (err?.statusCode === 403 && !rawBody.includes('Attention Required')));

        if (shouldTryPuppeteer && req.method !== 'POST') {
          console.log(`[Proxy] Attempting Stealth Puppeteer fallback for ${targetUrl}...`);
          try {
             const html = await fetchWithPuppeteer(targetUrl);

             if (isCloudflareResponse(html)) {
               if (!hasCustomCookie && targetHostname && isCloudflareHardBlock(html)) {
                 markHostWafBlocked(targetHostname);
               }
               return sendUpstreamFailure(
                 403,
                 `المصدر (${targetHostname || targetUrl}) محمي حالياً بواسطة Cloudflare (403).`,
                 html
               );
             }
             
             if (targetUrl.includes('.json') || targetUrl.includes('wp-json') || targetUrl.includes('/api/')) {
                try {
                  const cleanJson = html.replace(/<[^>]+>/g, '').trim();
                  const jsonObj = JSON.parse(cleanJson);
                  res.setHeader('Content-Type', 'application/json; charset=utf-8');
                  setInProxyCache(proxyCacheKey, JSON.stringify(jsonObj), 'application/json; charset=utf-8');
                  return res.status(200).json(jsonObj);
                } catch {
                  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
                  return res.status(200).send(html);
                }
             } else {
                res.setHeader('Content-Type', 'text/html; charset=utf-8');
                setInProxyCache(proxyCacheKey, html, 'text/html; charset=utf-8');
                return res.status(200).send(html);
             }
          } catch (pupErr) {
             console.warn(`[Proxy] Puppeteer fallback failed for ${targetUrl}: ${formatProxyErrorNote(pupErr)}`);
          }
        }

        return sendUpstreamFailure(
          err?.statusCode || 403,
          `تعذر جلب المحتوى من ${targetHostname || targetUrl} (${err?.statusCode || 403}).`,
          rawBody && rawBody.includes('<html') ? rawBody : undefined
        );
      }
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(targetUrl);
    } catch (urlErr) {
      console.warn(`[Proxy] Invalid targetUrl rejected: "${targetUrl}"`);
      return res.status(400).json({ error: `رابط غير صالح: ${targetUrl}` });
    }

    try {
      // Dynamically select a Referer that bypasses anti-hotlinking
      let referer = parsedUrl.origin;
    if (targetUrl.includes('novelping.com')) {
      referer = 'https://novelping.com/';
    } else if (targetUrl.includes('azorafly.com')) {
      referer = 'https://azorafly.com/';
    } else if (targetUrl.includes('olympustaff.com')) {
      referer = 'https://olympustaff.com/';
    } else if (targetUrl.includes('pstatic.net') || targetUrl.includes('webtoons.com')) {
      referer = 'https://www.webtoons.com/';
    } else if (targetUrl.includes('novel-index.com')) {
      referer = 'https://www.novel-index.com/';
    } else if (targetUrl.includes('readdetectiveconan.com') || targetUrl.includes('mangapill.com')) {
      referer = 'https://mangapill.com/';
    } else if (targetUrl.includes('lunarx.to') || targetUrl.includes('vault.lunarx.to')) {
      referer = 'https://lunarx.to/';
    } else if (targetUrl.includes('manhwa.boo') || targetUrl.includes('asurascans.com')) {
      referer = 'https://manhwa.boo/';
    } else if (targetUrl.includes('hangulplanet.com')) {
      referer = 'https://hangulplanet.com/';
    } else if (targetUrl.includes('rocksmanga.com')) {
      referer = 'https://rocksmanga.com/';
    } else if (targetUrl.includes('mangatuk.com')) {
      referer = 'https://mangatuk.com/';
    } else if (targetUrl.includes('despair-world.com') || targetUrl.includes('despair-manga.net')) {
      referer = 'https://despair-world.com/';
    } else if (targetUrl.includes('4j.qmeh2db.shop') || targetUrl.includes('animee4up.com') || targetUrl.includes('anime4up.')) {
      referer = 'https://4j.qmeh2db.shop/';
    }

      const isImage = targetUrl.match(/\.(jpeg|jpg|gif|png|webp|avif)(?:\?|$)/i) != null ||
                      targetUrl.includes('/api/reader/local-pages/') ||
                      (targetUrl.includes('/api/reader/series/') && targetUrl.includes('/pages/'));

      // Real-world modern desktop User-Agents to bypass simple agent blocking
      const USER_AGENTS = [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0'
      ];
      const defaultUserAgent = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

      const isApiRequest =
        targetUrl.includes('.json') ||
        targetUrl.includes('wp-json') ||
        targetUrl.includes('/rest/v1/') ||
        targetUrl.includes('/api/') ||
        parsedUrl.hostname.startsWith('api.');

      const headers: Record<string, string> = {
        'User-Agent': req.headers['x-proxy-user-agent'] as string || defaultUserAgent,
        'Accept': isApiRequest ? 'application/json, text/plain, */*' : 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
        'Referer': (isImage || isApiRequest) ? referer : 'https://www.google.com/',
        'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"Windows"',
        'Sec-Fetch-Dest': isImage ? 'image' : (isApiRequest ? 'empty' : 'document'),
        'Sec-Fetch-Mode': isImage ? 'no-cors' : 'cors',
        'Sec-Fetch-Site': 'cross-site',
        'Sec-Fetch-User': '?1',
        'Upgrade-Insecure-Requests': '1'
      };
      if (isApiRequest && referer && referer.startsWith('http')) {
        try {
          headers['Origin'] = new URL(referer).origin;
        } catch {}
      }

      if (req.headers['apikey']) {
        headers['apikey'] = String(req.headers['apikey']);
      }
      if (req.headers['authorization']) {
        headers['Authorization'] = String(req.headers['authorization']);
      }

      if (req.headers['x-proxy-cookie']) {
        headers['Cookie'] = sanitizeCookie(req.headers['x-proxy-cookie'] as string);
      }

      // Smart Retry Mechanism - specifically for Timeouts (تايم أوت) / Slow connections
      let response: Response | null = null;
      let lastError: any = null;
      const maxAttempts = 3;
      let attempt = 0;

      while (attempt < maxAttempts) {
        attempt++;
        const controller = new AbortController();
        // Set a 20-second timeout per attempt
        const timeout = setTimeout(() => controller.abort(), 20000);

        try {
          response = await fetch(targetUrl, { 
            headers,
            signal: controller.signal,
            redirect: 'follow'
          });
          clearTimeout(timeout);
          
          // If response is successful, break retry loop immediately
          if (response.ok) {
            break;
          }

          // If we got a timeout status from the upstream server, retry
          if (response.status === 504 || response.status === 408 || response.status === 502) {
            console.warn(`[Proxy] Attempt ${attempt} returned status ${response.status} for ${targetUrl}. Retrying...`);
            if (attempt < maxAttempts) {
              const delay = 1000 + Math.floor(Math.random() * 2000); // Random delay 1s-3s
              await new Promise(resolve => setTimeout(resolve, delay));
              continue;
            }
          }

          // Other non-timeout errors: do not retry to avoid overloading
          break;
        } catch (err: any) {
          clearTimeout(timeout);
          lastError = err;
          
          const isTimeout = err.name === 'AbortError' || err.code === 'ETIMEDOUT' || err.message?.includes('timeout');
          
          if (isTimeout) {
            console.warn(`[Proxy] Attempt ${attempt} timed out for ${targetUrl}.`);
            if (attempt < maxAttempts) {
              const delay = 1500 + Math.floor(Math.random() * 2000); // Random delay 1.5s-3.5s
              console.log(`[Proxy] Waiting ${delay}ms before retrying due to timeout...`);
              await new Promise(resolve => setTimeout(resolve, delay));
              continue;
            }
          }
          break; // Break on other severe network exceptions
        }
      }

      if (!response) {
        throw lastError || new Error('تعذر إكمال الطلب بسبب مشكلة في الاتصال');
      }

      if (!response.ok) {
        await response.text().catch(() => '');
        console.warn(`[Proxy] Upstream status ${response.status} from ${parsedUrl.hostname}`);
        const msg =
          response.status === 401
            ? `الموقع المصدر (${parsedUrl.hostname}) يتطلب تسجيل الدخول أو كوكي جلسة صالحة (401).`
            : `الموقع المصدر (${parsedUrl.hostname}) أعاد استجابة (${response.status} ${response.statusText || 'طلب مرفوض'}). قد يكون محمياً بـ Cloudflare أو مقيداً.`;
        return sendUpstreamFailure(response.status, msg);
      }

      // Check if the response is an image or document
      const contentType = response.headers.get('content-type') || '';
      
      if (contentType.includes('image')) {
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache for 24 hours
        setInProxyCache(proxyCacheKey, buffer, contentType, 1000 * 60 * 60);
        return res.send(buffer);
      } else {
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const finalType = contentType || 'text/html; charset=utf-8';
        if (!hasCustomCookie && req.method === 'GET' && buffer.length > 0 && buffer.length < 2_000_000) {
          const textPreview = buffer.toString('utf-8', 0, Math.min(buffer.length, 4096));
          if (!isCloudflareResponse(textPreview)) {
            setInProxyCache(proxyCacheKey, buffer, finalType, 1000 * 60 * 3);
          }
        }
        res.setHeader('Content-Type', finalType);
        return res.send(buffer);
      }
    } catch (err: any) {
      console.warn(`[Proxy] Request failed for ${parsedUrl.hostname}: ${formatProxyErrorNote(err)}`);
      const isTimeout = err.name === 'AbortError' || err.code === 'ETIMEDOUT' || err.message?.includes('timeout');
      if (isTimeout) {
        return sendUpstreamFailure(504, 'انتهت مهلة الاتصال بالموقع المصدر (20 ثانية). يبدو أن السيرفر بطيء جداً حالياً أو قام بحظر الاتصال من منطقتك.');
      }
      if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
        return sendUpstreamFailure(404, `تعذر العثور على عنوان الموقع (${targetUrl}). تأكد من صحة الرابط أو أن الموقع لا يزال قيد العمل.`);
      }
      return sendUpstreamFailure(500, `خطأ أثناء جلب المحتوى الخارجي: ${err.message || 'خطأ غير معروف'}`);
    }
  });

  // --- Movies World (CimaLight) APIs ---
  // 1. Movies List Endpoint
  app.get('/api/movies/list', async (req, res) => {
    const cat = (req.query.cat as string) || 'english-movies2';
    const page = parseInt(req.query.page as string) || 1;
    const url = `https://r.cimalight.co/category.php?cat=${encodeURIComponent(cat)}&page=${page}`;

    try {
      const html = await (cloudscraper as any).get(url) as string;
      const $ = cheerio.load(html);
      const movies: any[] = [];

      $('a[href*="watch.php?vid="]').each((_, el) => {
        const href = $(el).attr('href') || '';
        const match = href.match(/vid=([a-zA-Z0-9]+)/);
        if (!match) return;
        const vid = match[1];

        if (movies.some(m => m.id === vid)) return;

        const parent = $(el).closest('li, .video-box, .col-md-3, .col-sm-4, div.thumbnail, .pm-li-video');
        const rawTitle = $(el).attr('title') || $(parent).find('h3, h4, .title, .video-title, a[title]').first().text().trim() || $(el).text().trim();
        let img = $(el).find('img').attr('src') || $(el).find('img').attr('data-src') || $(parent).find('img').attr('src') || $(parent).find('img').attr('data-src') || '';
        if (img && img.startsWith('//')) img = 'https:' + img;

        const duration = $(parent).find('.pm-label-duration, .duration').first().text().trim();
        
        // Clean quality string
        const qualSnippet = $(parent).find('.hot, .ribon span, .pm-video-labels').text();
        let quality = 'HD';
        const qMatch = qualSnippet.match(/WEB-DL|BluRay|HD|CAM|HDRip|1080p|720p|4K/i);
        if (qMatch) {
          quality = qMatch[0].toUpperCase();
        }

        // Clean title
        const title = rawTitle.replace(/\s+/g, ' ').trim();
        if (!title) return;

        movies.push({
          id: vid,
          title,
          poster: img || `https://r.cimalight.co/uploads/thumbs/${vid}-1.jpg`,
          duration: duration || '',
          quality,
          watchUrl: href.startsWith('http') ? href : `https://r.cimalight.co/${href}`,
          category: cat
        });
      });

      res.json({
        success: true,
        category: cat,
        page,
        movies
      });
    } catch (err: any) {
      console.error('[Movies List API] Error:', err);
      res.status(500).json({ success: false, error: err.message || 'Failed to fetch movies list' });
    }
  });

  // 2. Movie Details & Watch/Download Servers Endpoint
  app.get('/api/movies/details', async (req, res) => {
    const vid = req.query.vid as string;
    if (!vid) {
      return res.status(400).json({ error: 'Movie vid is required' });
    }

    const watchUrl = `https://r.cimalight.co/watch.php?vid=${encodeURIComponent(vid)}`;
    const dlUrl = `https://r.cimalight.co/downloads.php?vid=${encodeURIComponent(vid)}`;

    try {
      const [watchHtml, dlHtml] = await Promise.all([
        (cloudscraper as any).get(watchUrl).catch(() => '') as Promise<string>,
        (cloudscraper as any).get(dlUrl).catch(() => '') as Promise<string>
      ]);

      const $w = cheerio.load(watchHtml);
      const $d = cheerio.load(dlHtml);

      const rawTitle = $w('h1').first().text().trim() || $w('title').text().replace('- سيما لايت', '').trim();
      const title = rawTitle.replace(/\s+/g, ' ').trim();

      let poster = $w('meta[property="og:image"]').attr('content') || $w('.pm-modal-video-info img').attr('src') || `https://r.cimalight.co/uploads/thumbs/${vid}-1.jpg`;
      if (poster.startsWith('//')) poster = 'https:' + poster;

      const rawDesc = $w('#pm-video-description, .entry-content, .description, .pm-modal-video-info p').text().trim() || $w('meta[name="description"]').attr('content') || '';
      const description = rawDesc.replace(/\s+/g, ' ').trim();

      const duration = $w('.pm-label-duration, .duration, .xtraprogress i').first().text().trim();

      // Extract servers from downloads page
      const servers: any[] = [];
      $d('a').each((_, el) => {
        const href = $d(el).attr('href') || '';
        const name = $d(el).text().trim();
        if (href && (href.includes('gofile') || href.includes('viking') || href.includes('forafile') || href.includes('savefiles') || href.includes('usersdrive') || href.includes('mediafire') || href.includes('mega') || href.includes('drive') || href.includes('abstream') || href.includes('1fichier') || href.includes('stream') || href.includes('vidguard') || href.includes('dood') || href.includes('streamtape') || href.includes('mp4upload'))) {
          let type = 'download';
          let embedUrl = '';
          if (href.includes('abstream.to')) {
            type = 'stream';
            embedUrl = href.replace('/d/', '/e/');
          }
          if (!servers.some(s => s.url === href)) {
            servers.push({
              name: name || 'Server',
              url: href,
              embedUrl,
              type
            });
          }
        }
      });

      // Related movies from watch page
      const relatedMovies: any[] = [];
      $w('a[href*="watch.php?vid="]').each((_, el) => {
        const rHref = $w(el).attr('href') || '';
        const rMatch = rHref.match(/vid=([a-zA-Z0-9]+)/);
        if (!rMatch) return;
        const rVid = rMatch[1];
        if (rVid === vid || relatedMovies.some(m => m.id === rVid)) return;

        const rTitle = $w(el).attr('title') || $w(el).text().trim();
        let rImg = $w(el).find('img').attr('src') || `https://r.cimalight.co/uploads/thumbs/${rVid}-1.jpg`;
        if (rImg && rImg.startsWith('//')) rImg = 'https:' + rImg;

        if (rTitle && relatedMovies.length < 12) {
          relatedMovies.push({
            id: rVid,
            title: rTitle.replace(/\s+/g, ' ').trim(),
            poster: rImg,
            watchUrl: rHref.startsWith('http') ? rHref : `https://r.cimalight.co/${rHref}`
          });
        }
      });

      res.json({
        success: true,
        movie: {
          id: vid,
          title,
          poster,
          description,
          duration,
          watchUrl,
          servers,
          relatedMovies
        }
      });
    } catch (err: any) {
      console.error('[Movie Details API] Error:', err);
      res.status(500).json({ success: false, error: err.message || 'Failed to fetch movie details' });
    }
  });

  // 3. Movies Search Endpoint
  app.get('/api/movies/search', async (req, res) => {
    const q = req.query.q as string;
    if (!q || !q.trim()) {
      return res.json({ success: true, results: [] });
    }

    try {
      const responseHtml = await (cloudscraper as any).post({
        url: 'https://r.cimalight.co/ajax-search.php',
        form: { queryString: q.trim() }
      }) as string;

      const $ = cheerio.load(responseHtml);
      const results: any[] = [];

      $('li[data-video-id], a[href*="watch.php?vid="]').each((_, el) => {
        const vid = $(el).attr('data-video-id') || $(el).attr('href')?.match(/vid=([a-zA-Z0-9]+)/)?.[1];
        if (!vid || results.some(r => r.id === vid)) return;

        const title = $(el).text().trim().replace(/\s+/g, ' ');
        if (!title) return;

        results.push({
          id: vid,
          title,
          poster: `https://r.cimalight.co/uploads/thumbs/${vid}-1.jpg`,
          watchUrl: `https://r.cimalight.co/watch.php?vid=${vid}`
        });
      });

      res.json({
        success: true,
        query: q,
        results
      });
    } catch (err: any) {
      console.error('[Movies Search API] Error:', err);
      res.status(500).json({ success: false, error: err.message || 'Search failed' });
    }
  });

  // Translation Helper API via Gemini
  app.post('/api/translate', async (req, res) => {
    const { text, prompt } = req.body;
    if (!text) {
      return res.status(400).json({ success: false, error: 'Text is required' });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.7-flash',
        contents: text,
        config: {
          systemInstruction: prompt || "قم بترجمة النص الإنجليزي التالي المأخوذ من رواية إلى لغة عربية أدبية فصيحة وممتعة، وحافظ على تنسيق الفقرات ولا تقم بتغيير أسماء الشخصيات والتقنيات والمصطلحات إلا لتناسب السياق الأدبي الفصيح.",
        }
      });

      res.json({
        success: true,
        translatedText: response.text
      });
    } catch (err: any) {
      console.error('[Translation API] Error:', err);
      res.status(500).json({ success: false, error: err.message || 'Translation failed' });
    }
  });

  // WordPress Novel Automated Publishing API
  app.post('/api/wp/post', async (req, res) => {
    const { siteUrl, username, password, title, content, status, postType, categories, tags } = req.body;

    if (!siteUrl || !username || !password || !title || !content) {
      return res.status(400).json({ success: false, error: 'جميع حقول الاتصال والمحتوى مطلوبة' });
    }

    // Standardize siteUrl: make sure it has protocol and no trailing slash
    let base = siteUrl.trim();
    if (!base.startsWith('http://') && !base.startsWith('https://')) {
      base = 'https://' + base;
    }
    base = base.replace(/\/+$/, '');

    // WordPress REST API endpoint
    // Standard endpoint is: /wp-json/wp/v2/posts (or custom post type if provided)
    const typePath = postType && postType !== 'post' ? postType : 'posts';
    const wpApiUrl = `${base}/wp-json/wp/v2/${typePath}`;

    const authHeader = 'Basic ' + Buffer.from(`${username.trim()}:${password.trim()}`).toString('base64');

    try {
      const response = await fetch(wpApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
        },
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          status: status || 'draft', // default to draft for translator safety
          categories: categories || [],
          tags: tags || []
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error('[WordPress API] Failed response:', response.status, errText);
        throw new Error(`WordPress returned status ${response.status}: ${errText || response.statusText}`);
      }

      const postData = await response.json();
      res.json({
        success: true,
        post: {
          id: postData.id,
          link: postData.link,
          title: postData.title?.rendered || title,
          status: postData.status
        }
      });
    } catch (err: any) {
      console.error('[WordPress API] Error:', err);
      res.status(500).json({
        success: false,
        error: err.message || 'فشلت عملية النشر إلى ووردبريس. تأكد من صحة الرابط وبيانات الاعتماد (كلمة مرور التطبيق).'
      });
    }
  });

  // Dynamic Sitemap Generator for Google Search Console

  app.get('/sitemap.xml', async (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers.host || 'manhwa-world.onrender.com';
    const baseUrl = `${protocol}://${host}`;

    const now = Date.now();
    // If cache is empty or expired, trigger update
    if (sitemapSlugsCache.length === 0) {
      console.log('[Sitemap] Cache is empty, fetching synchronously...');
      const fetched = await fetchSitemapSlugs();
      if (fetched.length > 0) {
        sitemapSlugsCache = fetched;
        lastSitemapFetchTime = now;
      }
    } else if (now - lastSitemapFetchTime > SITEMAP_CACHE_TTL) {
      console.log('[Sitemap] Cache expired, fetching in background...');
      fetchSitemapSlugs().then(fetched => {
        if (fetched.length > 0) {
          sitemapSlugsCache = fetched;
          lastSitemapFetchTime = Date.now();
          console.log(`[Sitemap] Background cache updated with ${fetched.length} slugs.`);
        }
      }).catch(err => {
        console.warn('[Sitemap] Background fetch error:', err);
      });
    }

    // Prepare active slug list: use cache if available, otherwise fall back
    const activeSlugs = sitemapSlugsCache.length > 0 ? sitemapSlugsCache : FALLBACK_SLUGS;

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

    // 1. Homepage
    xml += `  <url>\n`;
    xml += `    <loc>${baseUrl}/</loc>\n`;
    xml += `    <changefreq>daily</changefreq>\n`;
    xml += `    <priority>1.0</priority>\n`;
    xml += `  </url>\n`;

    // 2. Add static views
    const staticViews = ['mylists', 'history', 'search'];
    for (const view of staticViews) {
      xml += `  <url>\n`;
      xml += `    <loc>${baseUrl}/?view=${view}</loc>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.5</priority>\n`;
      xml += `  </url>\n`;
    }

    // 3. Dynamic Manhua series pages
    for (const slug of activeSlugs) {
      xml += `  <url>\n`;
      xml += `    <loc>${baseUrl}/?manga=${slug}</loc>\n`;
      xml += `    <changefreq>daily</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      xml += `  </url>\n`;
    }

    // 4. Include Mock Manhuas if they aren't already included
    for (const manhua of mockManhuas) {
      if (!activeSlugs.includes(manhua.id)) {
        xml += `  <url>\n`;
        xml += `    <loc>${baseUrl}/?manga=${manhua.id}</loc>\n`;
        xml += `    <changefreq>weekly</changefreq>\n`;
        xml += `    <priority>0.7</priority>\n`;
        xml += `  </url>\n`;
      }
    }

    xml += `</urlset>`;

    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  // Dynamic robots.txt serving
  app.get('/robots.txt', (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers.host || 'manhwa-world.onrender.com';
    const baseUrl = `${protocol}://${host}`;
    
    res.type('text/plain');
    res.send(`User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}/sitemap.xml`);
  });

  // Discord Webhook Room 1 (Arabic Manhwa) Status & Sync API (never exposes webhook secret)
  app.get('/api/discord/status', async (req, res) => {
    try {
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (host) rememberAppBaseUrl(`${proto}://${host}`);
      const status = await getArabicManhwaDiscordStatus(db);
      res.json({ ok: true, ...status });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: 'Failed reading Discord room status' });
    }
  });

  app.post('/api/discord/sync', async (req, res) => {
    try {
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const reqBaseUrl = host ? `${proto}://${host}` : undefined;
      if (reqBaseUrl) rememberAppBaseUrl(reqBaseUrl);
      const result = await syncArabicManhwaToDiscord(db, {
        appBaseUrl: reqBaseUrl,
        minCooldownMs: 45_000,
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: 'Failed syncing Discord Arabic Manhwa room' });
    }
  });

  // Vite integration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
    startDiscordArabicManhwaWorker(db);
  });
}

startServer();
