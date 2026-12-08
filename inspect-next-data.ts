import fs from 'fs';
import * as cheerio from 'cheerio';

const html = fs.readFileSync('wtr-chapter-1.html', 'utf8');
const $ = cheerio.load(html);

const nextDataRaw = $('#__NEXT_DATA__').html();
if (nextDataRaw) {
  const nextData = JSON.parse(nextDataRaw);
  console.log("Keys in pageProps:", Object.keys(nextData.props.pageProps));
  console.log("pageProps overview:", JSON.stringify(nextData.props.pageProps, null, 2).slice(0, 2000));
}
