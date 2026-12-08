import { GameItem, GameDetails } from '../types';

export const fetchWifiGames = async (query: string = '', page: number = 1): Promise<GameItem[]> => {
  try {
    // wifi4games doesn't support pagination via /search/query/page.
    // If it's a search and page > 1, just return empty to stop pagination.
    if (query && page > 1) {
      return [];
    }
    
    const url = query 
      ? `https://www.wifi4games.com/search/${encodeURIComponent(query)}`
      : `https://www.wifi4games.com/pc_games/${page}`;
      
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(url)}`;
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error('Network response was not ok');
    
    const html = await res.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    
    const games: GameItem[] = [];
    
    const gameLinks = doc.querySelectorAll('a[href^="/pc_games/"]');
    const seenLinks = new Set<string>();

    gameLinks.forEach(link => {
      const href = link.getAttribute('href');
      if (!href || href === '/pc_games/' || seenLinks.has(href)) return;
      
      const img = link.querySelector('img');
      if (!img) return;
      
      const title = img.getAttribute('alt') || link.querySelector('.strong')?.textContent?.trim() || '';
      if (!title || title.length < 2) return;
      
      let cover = img.getAttribute('src') || '';
      if (cover && !cover.startsWith('http')) {
        cover = `https://www.wifi4games.com${cover}`;
      }
      
      const infoDiv = link.querySelector('.info');
      let size = '';
      if (infoDiv) {
         const sizeSpan = infoDiv.querySelector('.light');
         if (sizeSpan) size = sizeSpan.textContent?.replace('بحجم', '')?.trim() || '';
      }
      
      games.push({
        id: href,
        title: title,
        coverUrl: cover,
        size: size,
        source: 'wifi4games'
      });
      
      seenLinks.add(href);
    });
    
    return games;
  } catch (err) {
    console.error('Failed to fetch wifi4games:', err);
    return [];
  }
};

export const fetchGameDetails = async (id: string): Promise<GameDetails | null> => {
  try {
    const url = `https://www.wifi4games.com${id}`;
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(url)}`;
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error('Network response was not ok');
    
    const html = await res.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    
    let title = doc.querySelector('h1')?.textContent?.trim() || '';
    
    let coverUrl = '';
    const metaOgImage = doc.querySelector('meta[property="og:image"]');
    if (metaOgImage) {
      coverUrl = metaOgImage.getAttribute('content') || '';
      // Fix double https that wifi4games sometimes outputs
      coverUrl = coverUrl.replace(/^https:\/\/https:\/\//, 'https://');
      if (coverUrl && !coverUrl.startsWith('http')) coverUrl = `https://www.wifi4games.com${coverUrl}`;
    }
    
    let description = '';
    const h3s = Array.from(doc.querySelectorAll('h3.h3_head'));
    const storyH3 = h3s.find(h3 => h3.textContent?.includes('حكاية اللعبة'));
    if (storyH3 && storyH3.nextElementSibling && storyH3.nextElementSibling.tagName === 'P') {
      description = storyH3.nextElementSibling.textContent?.trim() || '';
    } else {
      const descEl = doc.querySelector('.post_text');
      if (descEl) {
        description = Array.from(descEl.childNodes)
          .filter(n => n.nodeType === Node.TEXT_NODE || (n.nodeType === Node.ELEMENT_NODE && ((n as Element).tagName === 'BR' || (n as Element).tagName === 'P')))
          .map(n => n.textContent)
          .join('\n')
          .replace(/\n+/g, '\n')
          .trim();
      }
    }
    
    const images: string[] = [];
    const screenshotImgs = doc.querySelectorAll('.slider-for img, #gallery img');
    screenshotImgs.forEach(img => {
      let src = img.getAttribute('data-lazy') || img.getAttribute('src');
      if (src) {
        if (!src.startsWith('http')) src = `https://www.wifi4games.com${src}`;
        images.push(src);
      }
    });
    
    const downloadLinks: { name: string; url: string; size?: string }[] = [];
    
    // Look for download buttons
    const downloadBtns = doc.querySelectorAll('a.download-btn');
    downloadBtns.forEach((btn, index) => {
      let href = btn.getAttribute('href');
      if (href) {
        if (!href.startsWith('http')) href = `https://www.wifi4games.com${href}`;
        let name = btn.textContent?.trim() || `تحميل رابط ${index + 1}`;
        downloadLinks.push({ name, url: href });
      }
    });

    // Extract size and other info if possible
    let size = '';
    let category = '';
    let releaseDate = '';
    const ulList = doc.querySelector('.box_white_shadow ul');
    if (ulList) {
      const lis = ulList.querySelectorAll('li');
      lis.forEach(li => {
        const text = li.textContent || '';
        if (text.includes('بحجم')) size = text.replace('بحجم', '').trim();
      });
    }

    return {
      id,
      title,
      coverUrl,
      description,
      images,
      downloadLinks,
      size,
      source: 'wifi4games',
      category,
      releaseDate
    };
  } catch (err) {
    console.error('Failed to fetch game details:', err);
    return null;
  }
};
