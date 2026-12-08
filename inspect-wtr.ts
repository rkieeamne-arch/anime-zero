import fs from 'fs';
import * as cheerio from 'cheerio';

const html = fs.readFileSync('wtr-chapter-1.html', 'utf8');
const $ = cheerio.load(html);

console.log("Title tag:", $('title').text());
console.log("h1:", $('h1').text());
console.log("h2:", $('h2').text());
console.log("p count:", $('p').length);
$('p').slice(0, 10).each((i, el) => {
  console.log(`P ${i}:`, $(el).text().slice(0, 80));
});

console.log("--- Check scripts ---");
$('script').each((i, el) => {
  const src = $(el).attr('src');
  const id = $(el).attr('id');
  const content = $(el).html() || '';
  if (id) console.log("Script ID:", id, content.slice(0, 100));
  if (content.includes('chapter') || content.includes('content') || content.includes('text') || content.includes('data')) {
    console.log("Script match:", content.slice(0, 150));
  }
});
