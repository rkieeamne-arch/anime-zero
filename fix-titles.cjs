const fs = require('fs');

let nc = fs.readFileSync('src/sources/novelcool.ts', 'utf8');

nc = nc.replace(
  "const title = $(el).find('.book-name').text().trim() || $(el).attr('title');",
  "const title = $(el).attr('title') || $(el).find('.book-name').first().text().trim();"
);

fs.writeFileSync('src/sources/novelcool.ts', nc);
