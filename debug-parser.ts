import fetch from 'node-fetch';
import { load } from 'cheerio';

async function debugParser() {
  const res = await fetch('https://novellunar.com/library', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
  });
  const html = await res.text();
  const $ = load(html);

  let rscText = "";
  $("script").each((_, el) => {
    const text = $(el).html() || "";
    if (text.includes("self.__next_f.push")) {
      rscText += text + "\n";
    }
  });

  const clean = rscText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  console.log('Clean length:', clean.length);

  const novelMap = new Map<string, any>();
  const regex1 = /"slug":"([^"]+)".*?"title":"([^"]+)"/g;
  let match;
  while ((match = regex1.exec(clean)) !== null) {
    const slug = match[1];
    let title = match[2];
    if (title !== 'ongoing' && title !== 'completed' && title !== 'active') {
      novelMap.set(slug, { slug, title });
    }
  }

  console.log('RSC parsed novels count:', novelMap.size);
  console.log('Sample RSC novels:', Array.from(novelMap.values()).slice(0, 5));
}

debugParser();
