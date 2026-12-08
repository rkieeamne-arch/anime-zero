import { proxiedFetch } from './src/sources/fetch';

async function scan() {
  const scripts = [
    'https://wtr-lab.com/_next/static/chunks/d0fc9ac6c2aa1bbe.js',
    'https://wtr-lab.com/_next/static/chunks/57094b7c04b6e3f3.js',
    'https://wtr-lab.com/_next/static/chunks/fb85c94888c0e3c8.js',
    'https://wtr-lab.com/_next/static/chunks/900d64c4baf76d79.js'
  ];

  for (const s of scripts) {
    try {
      const res = await proxiedFetch(s);
      const text = await res.text();
      console.log(`Script ${s.split('/').pop()} length:`, text.length);
      const matches = text.match(/\/api\/[a-zA-Z0-9_\-\/]+/g) || [];
      if (matches.length) console.log("  APIs:", Array.from(new Set(matches)));
      
      const v2Matches = text.match(/https?:\/\/[^\s"']+/g) || [];
      const wtrUrls = v2Matches.filter(u => u.includes('wtr-lab'));
      if (wtrUrls.length) console.log("  WTR URLs:", Array.from(new Set(wtrUrls)));

      const chapterRoutes = text.match(/\/chapter[a-zA-Z0-9_\-\/]+/g) || [];
      if (chapterRoutes.length) console.log("  Chapter routes:", Array.from(new Set(chapterRoutes)));
    } catch(e) {
      console.error("Failed", s);
    }
  }
}
scan();
