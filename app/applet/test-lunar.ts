import fetch from 'node-fetch';
import { load } from 'cheerio';

async function run() {
  try {
    const urls = [
      'https://novellunar.com/library',
      'https://novellunar.com/library?keyword=solo',
      'https://novellunar.com/library?search=solo',
      'https://novellunar.com/library?q=solo',
    ];

    for (const url of urls) {
      console.log('Fetching:', url);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      });
      const html = await res.text();
      const $ = load(html);

      const items: any[] = [];
      $('a[href*="/novel/"], a[href*="/series/"], a[href*="/book/"], a[href*="/read/"]').each((_, el) => {
        const href = $(el).attr('href');
        const text = $(el).text().trim();
        items.push({ href, text: text.substring(0, 40) });
      });

      console.log('Found hrefs count:', items.length);
      console.log('Sample items:', items.slice(0, 8));

      // Look for next data or JSON in scripts
      const scripts: string[] = [];
      $('script').each((_, el) => {
        const h = $(el).html() || '';
        if (h.includes('title') || h.includes('slug') || h.includes('cover')) {
          scripts.push(h.substring(0, 300));
        }
      });
      console.log('Matching scripts count:', scripts.length);
      if (scripts.length > 0) {
        console.log('Sample script snippet:', scripts[0]);
      }
    }
  } catch (err) {
    console.error('Error:', err);
  }
}

run();
