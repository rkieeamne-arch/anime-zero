import { proxiedFetch } from './src/sources/fetch';
import fs from 'fs';

async function test() {
  const html = fs.readFileSync('wtr-chapter-1.html', 'utf8');
  const scriptMatches = html.match(/src="([^"]+\.js)"/g) || [];
  const scripts = scriptMatches.map(m => m.replace(/^src="/, '').replace(/"$/, ''));

  for (const s of scripts) {
    const url = 'https://wtr-lab.com' + s;
    try {
      const res = await proxiedFetch(url);
      const text = await res.text();
      if (text.includes('FormatReaderApiResponse') || text.includes('arr:')) {
        console.log(`Found in ${s.split('/').pop()}`);
        let pos = text.indexOf('FormatReaderApiResponse');
        if (pos !== -1) {
          console.log(text.slice(Math.max(0, pos - 200), pos + 800));
        }
        let pos2 = text.indexOf('arr:');
        if (pos2 !== -1) {
          console.log("arr: context:", text.slice(Math.max(0, pos2 - 100), pos2 + 500));
        }
      }
    } catch(e) {}
  }
}
test();
