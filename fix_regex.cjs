const fs = require('fs');
let content = fs.readFileSync('src/sources/galaxynovels.ts', 'utf8');
content = content.replace("id: `scr-galaxy-ch-html-${chUrl.replace(/\\\\//g, '_')}`", "id: `scr-galaxy-ch-html-${chUrl.replace(/\\//g, '_')}`");
fs.writeFileSync('src/sources/galaxynovels.ts', content);
