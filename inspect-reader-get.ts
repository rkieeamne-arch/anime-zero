import { proxiedFetch } from './src/sources/fetch';

async function test() {
  const url = 'https://wtr-lab.com/_next/static/chunks/f227fa26297faf1b.js';
  const res = await proxiedFetch(url);
  const text = await res.text();
  
  let pos = 0;
  while ((pos = text.indexOf('/api/reader/get', pos)) !== -1) {
    console.log("--- Occurrence of /api/reader/get ---");
    console.log(text.slice(Math.max(0, pos - 150), pos + 250));
    pos += 15;
  }
}
test();
