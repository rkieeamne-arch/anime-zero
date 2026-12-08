const fs = require('fs');
let idx = fs.readFileSync('src/sources/index.ts', 'utf8');

if (!idx.includes('freewebnovel')) {
  idx = idx.replace("import { novelcoolSourceHandler } from './novelcool';", "import { novelcoolSourceHandler } from './novelcool';\nimport { freewebnovelSourceHandler } from './freewebnovel';");
  idx = idx.replace("novelcool: novelcoolSourceHandler,", "novelcool: novelcoolSourceHandler,\n  freewebnovel: freewebnovelSourceHandler,");
  fs.writeFileSync('src/sources/index.ts', idx);
}
