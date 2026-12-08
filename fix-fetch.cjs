const fs = require('fs');
let nc = fs.readFileSync('src/sources/novelcool.ts', 'utf8');

// Add import
if (!nc.includes('proxiedFetch')) {
   nc = nc.replace("import { load } from 'cheerio';", "import { load } from 'cheerio';\nimport { proxiedFetch } from './fetch';");
}

nc = nc.replace(/const proxiedUrl = `\/api\/proxy\?url=\${encodeURIComponent\(url\)}`;\s*const response = await fetch\(proxiedUrl\);\s*if \(!response\.ok\) throw new Error\(`HTTP error! status: \${response\.status}`\);/g, "const response = await proxiedFetch(url);");

nc = nc.replace(/const proxiedUrl = `\/api\/proxy\?url=\${encodeURIComponent\(sourceUrl\)}`;\s*const response = await fetch\(proxiedUrl\);\s*if \(!response\.ok\) throw new Error\(`HTTP error! status: \${response\.status}`\);/g, "const response = await proxiedFetch(sourceUrl);");

nc = nc.replace(/const proxiedUrl = `\/api\/proxy\?url=\${encodeURIComponent\(chapterUrl\)}`;\s*const response = await fetch\(proxiedUrl\);\s*if \(!response\.ok\) throw new Error\(`HTTP error! status: \${response\.status}`\);/g, "const response = await proxiedFetch(chapterUrl);");

fs.writeFileSync('src/sources/novelcool.ts', nc);
