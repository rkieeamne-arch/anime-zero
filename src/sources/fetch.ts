export function getProxiedUrl(url?: string): string | undefined {
  if (!url) return undefined;
  let trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;

  // Prevent double-proxying or recursive proxy nesting
  if (trimmed.includes('/api/proxy')) {
    let unwrapped = trimmed;
    let loop = 0;
    while (unwrapped.includes('/api/proxy') && loop < 5) {
      loop++;
      const match = unwrapped.match(/(?:\/api\/proxy|%2Fapi%2Fproxy)(?:\?url=|%3Furl%3D)(.+)$/i);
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

  // If already a clean absolute HTTP/HTTPS URL
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return `/api/proxy?url=${encodeURIComponent(trimmed)}`;
  }

  // If already relative /api/proxy URL
  if (trimmed.startsWith('/api/proxy')) {
    return trimmed;
  }

  return `/api/proxy?url=${encodeURIComponent(trimmed)}`;
}

export interface ProxiedFetchOptions extends RequestInit {
  bypassCache?: boolean;
}

export async function proxiedFetch(input: RequestInfo | URL, init?: ProxiedFetchOptions, retries: number = 0): Promise<Response> {
  let url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (url.startsWith('http')) {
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

  if (url.includes('/api/proxy')) {
    headers.set('X-Proxy-Client', '1');
    if (shouldBypass) {
      headers.set('X-Proxy-Bypass-Cache', '1');
      if (!url.includes('fresh=1')) {
        url += (url.includes('?') ? '&' : '?') + 'fresh=1';
      }
    }
  }
  if (typeof window !== 'undefined') {
    const bypassCookie = localStorage.getItem('manhua_bypass_cookie');
    const bypassUserAgent = localStorage.getItem('manhua_bypass_user_agent');
    if (bypassCookie && !headers.has('X-Proxy-Cookie')) {
      headers.set('X-Proxy-Cookie', bypassCookie);
    }
    if (bypassUserAgent && !headers.has('X-Proxy-User-Agent')) {
      headers.set('X-Proxy-User-Agent', bypassUserAgent);
    }
  }

  let lastError: any = null;
  const timeoutMs = url.includes('/api/proxy') ? 28000 : 18000;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...fetchInit,
        cache: shouldBypass ? 'no-store' : fetchInit.cache,
        headers,
        signal: fetchInit.signal || controller.signal
      });

      const upstreamStatusHeader = response.headers.get('X-Proxy-Upstream-Status');
      const effectiveStatus = upstreamStatusHeader ? parseInt(upstreamStatusHeader, 10) : response.status;
      const isUpstreamBlocked = !response.ok || (upstreamStatusHeader !== null && !Number.isNaN(effectiveStatus) && effectiveStatus >= 400);
      
      if (isUpstreamBlocked) {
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

        // If status is 429 or >= 500 and we have retries left, retry after exponential backoff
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
