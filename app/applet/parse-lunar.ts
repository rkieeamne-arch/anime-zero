import fetch from 'node-fetch';
import { load } from 'cheerio';

async function parseNextF(url: string) {
  console.log('Fetching:', url);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
  });
  const html = await res.text();
  const $ = load(html);

  const novels: any[] = [];
  
  $('script').each((_, el) => {
    const text = $(el).html() || '';
    if (text.includes('self.__next_f.push')) {
      const regex = /"slug":"([^"]+)".*?"title":"([^"]+)"/g;
      let match;
      while ((match = regex.exec(text)) !== null) {
        novels.push({ slug: match[1], title: match[2] });
      }
    }
  });

  console.log('Parsed Novels count:', novels.length);
  console.log('Sample parsed novels:', novels.slice(0, 10));

  const rawChunks: string[] = [];
  $('script').each((_, el) => {
    const text = $(el).html() || '';
    if (text.includes('self.__next_f.push')) {
      rawChunks.push(text);
    }
  });

  const fullPayload = rawChunks.join('\n');
  console.log('Full payload length:', fullPayload.length);

  const seriesMatches = fullPayload.match(/\/series\/[a-zA-Z0-9_-]+/g);
  console.log('Series URLs found:', Array.from(new Set(seriesMatches || [])).slice(0, 15));

  // Let's print out snippets that mention title and image
  const titleMatches = fullPayload.match(/"title":"([^"]+)"/g);
  console.log('Titles found:', titleMatches?.slice(0, 15));
}

parseNextF('https://novellunar.com/library');
