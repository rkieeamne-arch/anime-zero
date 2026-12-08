let proxyUnavailableUntil = 0;

export function isProxyUnavailable(): boolean {
  return typeof window !== 'undefined' && Date.now() < proxyUnavailableUntil;
}

export function markProxyUnavailable(durationMs: number = 60_000): void {
  if (typeof window !== 'undefined') {
    proxyUnavailableUntil = Date.now() + durationMs;
  }
}

export function unwrapProxiedUrl(url?: string): string | undefined {
  if (!url) return undefined;
  let trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;

  if (trimmed.includes('/api/proxy') || trimmed.includes('%2Fapi%2Fproxy')) {
    let unwrapped = trimmed;
    let loop = 0;
    while ((unwrapped.includes('/api/proxy') || unwrapped.includes('%2Fapi%2Fproxy')) && loop < 5) {
      loop++;
      const match = unwrapped.match(/(?:\/api\/proxy|%2Fapi%2Fproxy)(?:\?url=|%3Furl%3D)([^&]+)(?:&|$)/i) ||
        unwrapped.match(/(?:\/api\/proxy|%2Fapi%2Fproxy)(?:\?url=|%3Furl%3D)(.+)$/i);
      if (match) {
        try {
          unwrapped = decodeURIComponent(match[1]);
        } catch {
          unwrapped = match[1];
          break;
        }
      } else {
        break;
      }
    }
    trimmed = unwrapped.trim();
  }

  return trimmed;
}

export function getProxiedUrl(url?: string): string | undefined {
  const trimmed = unwrapProxiedUrl(url);
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    if (isProxyUnavailable()) {
      return trimmed;
    }
    return `/api/proxy?url=${encodeURIComponent(trimmed)}`;
  }

  if (trimmed.startsWith('/api/proxy')) {
    return trimmed;
  }

  return `/api/proxy?url=${encodeURIComponent(trimmed)}`;
}

export interface ProxiedFetchOptions extends RequestInit {
  bypassCache?: boolean;
}

function buildDirectHeaders(baseHeaders: Headers): Headers {
  const direct = new Headers();
  baseHeaders.forEach((value, key) => {
    if (!key.toLowerCase().startsWith('x-proxy-') && key.toLowerCase() !== 'x-use-puppeteer') {
      direct.set(key, value);
    }
  });
  return direct;
}

async function isSpaFallbackHtml(response: Response): Promise<boolean> {
  if (response.headers.get('X-Az-Proxy') === '1' || response.headers.has('X-Proxy-Upstream-Status')) {
    return false;
  }
  const cType = (response.headers.get('content-type') || '').toLowerCase();
  if (!cType.includes('text/html')) return false;
  try {
    const sample = await response.clone().text();
    return sample.includes('<div id="root"></div>') || sample.includes('<title>Anime Zero');
  } catch {
    return false;
  }
}

export async function proxiedFetch(input: RequestInfo | URL, init?: ProxiedFetchOptions, retries: number = 0): Promise<Response> {
  const rawInputUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const originalExternalUrl = unwrapProxiedUrl(rawInputUrl);
  const canFallbackDirect = Boolean(
    originalExternalUrl &&
    (originalExternalUrl.startsWith('http://') || originalExternalUrl.startsWith('https://'))
  );

  let url = rawInputUrl;
  if (url.startsWith('http') || url.includes('/api/proxy')) {
    url = getProxiedUrl(url) || url;
  }

  if (url.startsWith('/')) {
    if (typeof window === 'undefined') {
      url = `http://localhost:3000${url}`;
    }
  }

  const { bypassCache, ...fetchInit } = init || {};
  const headers = new Headers(fetchInit.headers);
  const shouldBypass =
    Boolean(bypassCache) ||
    fetchInit.cache === 'no-store' ||
    headers.get('X-Proxy-Bypass-Cache') === '1';

  const usingProxyRoute = url.includes('/api/proxy');
  if (usingProxyRoute) {
    headers.set('X-Proxy-Client', '1');
    if (shouldBypass) {
      headers.set('X-Proxy-Bypass-Cache', '1');
      if (!url.includes('fresh=1')) {
        url += (url.includes('?') ? '&' : '?') + 'fresh=1';
      }
    }
  } else if (canFallbackDirect) {
    // Going direct: remove custom X-Proxy headers so CORS preflight stays clean
    const cleanDirect = buildDirectHeaders(headers);
    headers.forEach((_, key) => headers.delete(key));
    cleanDirect.forEach((val, key) => headers.set(key, val));
  }

  if (usingProxyRoute && typeof window !== 'undefined') {
    const bypassCookie = localStorage.getItem('manhua_bypass_cookie');
    const bypassUserAgent = localStorage.getItem('manhua_bypass_user_agent');
    if (bypassCookie && !headers.has('X-Proxy-Cookie')) {
      headers.set('X-Proxy-Cookie', bypassCookie);
    }
    if (bypassUserAgent && !headers.has('X-Proxy-User-Agent')) {
      headers.set('X-Proxy-User-Agent', bypassUserAgent);
    }
  }

  const tryDirectFetch = async (): Promise<Response | null> => {
    if (!canFallbackDirect || !originalExternalUrl || typeof window === 'undefined') {
      return null;
    }
    const directCtrl = new AbortController();
    const directTimer = setTimeout(() => directCtrl.abort(), 16000);
    try {
      const directRes = await fetch(originalExternalUrl, {
        ...fetchInit,
        cache: shouldBypass ? 'no-store' : fetchInit.cache,
        headers: buildDirectHeaders(new Headers(fetchInit.headers)),
        signal: fetchInit.signal || directCtrl.signal,
      });
      if (directRes.ok) {
        return directRes;
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(directTimer);
    }
  };

  let lastError: any = null;
  const timeoutMs = usingProxyRoute ? 28000 : 18000;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...fetchInit,
        cache: shouldBypass ? 'no-store' : fetchInit.cache,
        headers,
        signal: fetchInit.signal || controller.signal,
      });

      if (usingProxyRoute && (response.status === 404 || response.status === 405 || await isSpaFallbackHtml(response))) {
        markProxyUnavailable(60_000);
        const directRes = await tryDirectFetch();
        if (directRes) return directRes;
        throw new Error('تعذر الوصول لوسيط الخادم حالياً');
      }

      const upstreamStatusHeader = response.headers.get('X-Proxy-Upstream-Status');
      const effectiveStatus = upstreamStatusHeader ? parseInt(upstreamStatusHeader, 10) : response.status;
      const isUpstreamBlocked = !response.ok || (upstreamStatusHeader !== null && !Number.isNaN(effectiveStatus) && effectiveStatus >= 400);

      if (isUpstreamBlocked) {
        if (usingProxyRoute && effectiveStatus >= 500 && !upstreamStatusHeader) {
          const directRes = await tryDirectFetch();
          if (directRes) return directRes;
        }

        let errorMessage = `خطأ في الاتصال (${effectiveStatus})`;
        try {
          const errText = await response.text();
          if (errText.includes('<title>Just a moment...</title>') || errText.includes('Attention Required! | Cloudflare')) {
            errorMessage = 'محمي بواسطة Cloudflare. يتطلب الموقع كوكي تخطي الحماية. (403 Forbidden)';
          } else if (errText.includes('1015') || errText.includes('rate limited') || effectiveStatus === 429) {
            errorMessage = 'تم تقييد الطلبات مؤقتاً من قبل خادم الموقع (Rate limit / 1015). يرجى الانتظار بضع ثوانٍ وإعادة المحاولة.';
          } else {
            try {
              const errData = JSON.parse(errText);
              if (errData && errData.error) {
                errorMessage = errData.error;
              }
            } catch {
              // Not JSON
            }
          }
        } catch {
          // Ignore text read error
        }

        if ((effectiveStatus >= 500 || effectiveStatus === 429) && attempt < retries) {
          const delay = effectiveStatus === 429 ? 1500 * (attempt + 1) : 600 * (attempt + 1);
          await new Promise(r => setTimeout(r, delay));
          continue;
        }

        throw new Error(errorMessage);
      }

      return response;
    } catch (err: any) {
      lastError = err;
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError || new Error('فشل الاتصال بالخادم');
}
