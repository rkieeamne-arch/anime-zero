const fs = require('fs');

// 1. update index.ts
let idx = fs.readFileSync('src/sources/index.ts', 'utf8');
idx = idx.replace("import { freewebnovelSourceHandler } from './freewebnovel';", "import { novelcoolSourceHandler } from './novelcool';");
idx = idx.replace("freewebnovel: freewebnovelSourceHandler,", "novelcool: novelcoolSourceHandler,");
fs.writeFileSync('src/sources/index.ts', idx);

// 2. update NovelsView.tsx
let nv = fs.readFileSync('src/views/NovelsView.tsx', 'utf8');
nv = nv.replace("import { freewebnovelSourceHandler } from '../sources/freewebnovel';", "import { novelcoolSourceHandler } from '../sources/novelcool';");
nv = nv.replace("const results = await freewebnovelSourceHandler.parsePopularList(1, query);", "const results = await novelcoolSourceHandler.parsePopularList(1, query);");
fs.writeFileSync('src/views/NovelsView.tsx', nv);

// 3. update NovelDetailsView.tsx
let ndv = fs.readFileSync('src/views/NovelDetailsView.tsx', 'utf8');
ndv = ndv.replace("import { freewebnovelSourceHandler } from '../sources/freewebnovel';", "import { novelcoolSourceHandler } from '../sources/novelcool';");
ndv = ndv.replace("const data: any = await freewebnovelSourceHandler.parseMangaDetails(manhua.sourceUrl || '');", "const data: any = await novelcoolSourceHandler.parseMangaDetails(manhua.sourceUrl || '');");
ndv = ndv.replace("const contentPages = await freewebnovelSourceHandler.parseChapterPages(ch.sourceUrl || '');", "const contentPages = await novelcoolSourceHandler.parseChapterPages(ch.sourceUrl || '');");
fs.writeFileSync('src/views/NovelDetailsView.tsx', ndv);

// remove freewebnovel.ts
if (fs.existsSync('src/sources/freewebnovel.ts')) {
   fs.unlinkSync('src/sources/freewebnovel.ts');
}

