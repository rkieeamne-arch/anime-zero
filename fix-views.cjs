const fs = require('fs');

// Fix NovelsView
let nv = fs.readFileSync('src/views/NovelsView.tsx', 'utf8');
nv = nv.replace(`const results = await freewebnovelSourceHandler.parsePopularList(1, query);
      setManhuas(results);`, `const results = await freewebnovelSourceHandler.parsePopularList(1, query);
      const mapped = results.map((r: any) => ({
        id: r.id,
        title: r.title,
        coverUrl: r.cover,
        sourceUrl: r.url,
        description: r.description || '',
        author: r.author || '',
        artist: '',
        status: 'مستمر',
        rating: 5,
        views: 0,
        releaseYear: new Date().getFullYear(),
        categories: [],
        chapters: []
      }));
      setManhuas(mapped as any);`);
nv = nv.replace(`src={manhua.cover ||`, `src={manhua.coverUrl ||`);
fs.writeFileSync('src/views/NovelsView.tsx', nv);

// Fix NovelDetailsView
let ndv = fs.readFileSync('src/views/NovelDetailsView.tsx', 'utf8');
ndv = ndv.replace(`const data = await freewebnovelSourceHandler.parseMangaDetails(manhua.sourceUrl || '');`, 
`const data: any = await freewebnovelSourceHandler.parseMangaDetails(manhua.sourceUrl || '');
        // map data to Manhua
        const mappedData: Partial<Manhua> = {
           title: data.title,
           coverUrl: data.cover,
           description: data.description,
           author: data.author,
           chapters: data.chapters.map((ch: any, idx: number) => ({
              id: ch.id,
              title: ch.name || ch.title,
              chapterNumber: idx + 1,
              sourceUrl: ch.url
           }))
        };
`);
ndv = ndv.replace(`setDetails(data);`, `setDetails(mappedData);`);
ndv = ndv.replace(`setDownloadEnd(data.chapters.length);`, `setDownloadEnd(mappedData.chapters?.length || 1);`);
ndv = ndv.replace(`const content = await freewebnovelSourceHandler.parseChapterPages(ch.sourceUrl || '');`, `const contentPages = await freewebnovelSourceHandler.parseChapterPages(ch.sourceUrl || '');
          const content = contentPages.map((p: any) => p.url);`);
ndv = ndv.replace(`displayManhua.cover ||`, `displayManhua.coverUrl ||`);

fs.writeFileSync('src/views/NovelDetailsView.tsx', ndv);
