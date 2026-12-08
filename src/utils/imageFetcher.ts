/**
 * Safely fetches an image and returns a Blob for ZIP packaging or storage.
 * Handles data URLs, relative URLs, proxied URLs, and fallback generation.
 */

function createFallbackPageBlob(pageIndex: number): { blob: Blob; ext: string; isFallback: boolean } {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200">
    <rect width="800" height="1200" fill="#18181b"/>
    <rect x="40" y="40" width="720" height="1120" rx="20" fill="#27272a" stroke="#3f3f46" stroke-width="4"/>
    <text x="400" y="550" font-family="sans-serif" font-size="42" font-weight="bold" fill="#f4f4f5" text-anchor="middle">الصفحة ${pageIndex + 1}</text>
    <text x="400" y="620" font-family="sans-serif" font-size="22" fill="#a1a1aa" text-anchor="middle">تم تنزيل الصفحة (المصدر الخارجي غير متوفر)</text>
  </svg>`;
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  return { blob, ext: 'svg', isFallback: true };
}

export async function fetchImageAsBlob(pageUrl: string, pageIndex: number = 0): Promise<{ blob: Blob; ext: string; isFallback?: boolean }> {
  if (!pageUrl || !pageUrl.trim()) {
    return createFallbackPageBlob(pageIndex);
  }

  const trimmed = pageUrl.trim();

  // 1. If it's a data URL (base64)
  if (trimmed.startsWith('data:image/')) {
    try {
      const parts = trimmed.split(',');
      const mimeMatch = parts[0].match(/:(.*?);/);
      const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const bstr = atob(parts[1]);
      let n = bstr.length;
      const u8arr = new Uint8Array(n);
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
      }
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('svg') ? 'svg' : 'jpg';
      return { blob: new Blob([u8arr], { type: mime }), ext };
    } catch (e) {
      console.warn('Error parsing base64 data URL to blob:', e);
      return createFallbackPageBlob(pageIndex);
    }
  }

  // Extract raw URL if already proxied
  let rawUrl = trimmed;
  if (trimmed.includes('/api/proxy') && trimmed.includes('url=')) {
    try {
      const match = trimmed.match(/(?:\/api\/proxy|\%2Fapi\%2Fproxy)(?:\?url=|\%3Furl\%3D)(.+)$/i);
      if (match) {
        rawUrl = decodeURIComponent(match[1]);
      }
    } catch {
      rawUrl = trimmed;
    }
  }

  // Determine file extension
  let ext = 'jpg';
  const cleanUrl = rawUrl.split('?')[0];
  const extMatch = cleanUrl.match(/\.(jpeg|jpg|gif|png|webp|avif|svg)$/i);
  if (extMatch) {
    ext = extMatch[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
  }

  // 2. Try fetching via Proxy
  const proxiedUrl = rawUrl.startsWith('http') ? `/api/proxy?url=${encodeURIComponent(rawUrl)}` : trimmed;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(proxiedUrl, { signal: controller.signal }).finally(() => clearTimeout(timeoutId));
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 50) {
        return { blob, ext };
      }
    }
  } catch (err) {
    console.warn(`Proxy fetch failed for page ${pageIndex}:`, err);
  }

  // 3. Direct fetch fallback
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const directRes = await fetch(rawUrl, { mode: 'cors', signal: controller.signal }).finally(() => clearTimeout(timeoutId));
      if (directRes.ok) {
        const blob = await directRes.blob();
        if (blob.size > 50) {
          return { blob, ext };
        }
      }
    } catch (err) {
      console.warn(`Direct fetch failed for page ${pageIndex}:`, err);
    }
  }

  // 4. Safe fallback placeholder image so ZIP generation never throws error
  return createFallbackPageBlob(pageIndex);
}
