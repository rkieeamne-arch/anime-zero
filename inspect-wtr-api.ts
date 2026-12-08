import fs from 'fs';

const html = fs.readFileSync('wtr-chapter-1.html', 'utf8');

// Find all api endpoints or fetch calls mentioned in the html / scripts
const matches = html.match(/\/api\/[a-zA-Z0-9_\-\/]+/g) || [];
console.log("Unique API endpoints found:", Array.from(new Set(matches)));

const scriptMatches = html.match(/src="([^"]+\.js)"/g) || [];
console.log("Script files:", scriptMatches);
