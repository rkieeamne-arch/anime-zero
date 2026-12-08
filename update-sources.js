const fs = require('fs');
let content = fs.readFileSync('src/sources/index.ts', 'utf8');
content = content.replace("import { webtoonsSourceHandler } from './webtoons';", "import { webtoonsSourceHandler } from './webtoons';\nimport { freewebnovelSourceHandler } from './freewebnovel';");
content = content.replace("webtoons: webtoonsSourceHandler,", "webtoons: webtoonsSourceHandler,\n  freewebnovel: freewebnovelSourceHandler,");
fs.writeFileSync('src/sources/index.ts', content);
