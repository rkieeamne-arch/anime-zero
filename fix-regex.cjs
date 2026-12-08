const fs = require('fs');
let nc = fs.readFileSync('src/sources/novelcool.ts', 'utf8');
nc = nc.split("/\\\\//g").join("/\\//g");
fs.writeFileSync('src/sources/novelcool.ts', nc);
