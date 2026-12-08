import { proxiedFetch } from './src/sources/fetch';
import fs from 'fs';

async function testAll() {
  const html = fs.readFileSync('wtr-chapter-1.html', 'utf8');
  const scriptMatches = html.match(/src="([^"]+\.js)"/g) || [];
  const scripts = scriptMatches.map(m => m.replace(/^src="/, '').replace(/"$/, ''));

  for (const s of scripts) {
    const url = 'https://wtr-lab.com' + s;
    try {
      const res = await proxiedFetch(url);
      const text = await res.text();
      const apis = text.match(/\/api\/[a-zA-Z0-9_\-\/]+/g) || [];
      const interesting = apis.filter(a => !a.includes('_next') && !a.includes('turbopack'));
      if (interesting.length > 0) {
        console.log(`Script ${s.split('/').pop()}:`, Array.from(new Set(interesting)));
      }
      if (text.includes('data_reader') || text.includes('chapter_data') || text.includes('raw_chapter') || text.includes('get_chapter') || text.includes('/chapter/')) {
        console.log(`Script ${s.split('/').pop()} contains chapter keywords!`);
        // find context around keywords
        const idx = text.indexOf('/api/');
        if (idx !== -1) {
          console.log("  context around /api/:", text.slice(Math.max(0, idx - 100), idx + 150));
        }
      }
    } catch(e) {}
  }
}
testAll();
