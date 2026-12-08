import cloudscraper from 'cloudscraper';

async function checkMoreChapterImages() {
  const searchRes = await cloudscraper.get({
    url: 'https://api.lunarx.to/api/manga/search?sort=popular&limit=10',
    headers: { 'User-Agent': 'Mozilla/5.0' }
  });
  const mangas = JSON.parse(searchRes).manga || [];

  for (const m of mangas) {
    try {
      const chRes = await cloudscraper.get({
        url: `https://api.lunarx.to/api/manga/${m.slug}`,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      const chData = JSON.parse(chRes);
      const ch = chData.data?.[0];
      if (ch) {
        const pRes = await cloudscraper.get({
          url: `https://api.lunarx.to/api/manga/${m.slug}/${ch.chapter}`,
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        const pData = JSON.parse(pRes);
        console.log(`${m.title} (${m.slug}) Ch ${ch.chapter}:`, (pData.data?.images || pData.images)?.[0]);
      }
    } catch (e: any) {
      console.log(`Failed for ${m.slug}:`, e.message);
    }
  }
}

checkMoreChapterImages();
