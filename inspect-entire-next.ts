import fs from 'fs';
import * as cheerio from 'cheerio';

const html = fs.readFileSync('wtr-chapter-1.html', 'utf8');
const $ = cheerio.load(html);
const nextData = JSON.parse($('#__NEXT_DATA__').html() || '{}');
console.log("query:", nextData.query);
console.log("page:", nextData.page);
