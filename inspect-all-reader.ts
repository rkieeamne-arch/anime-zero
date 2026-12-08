import { proxiedFetch } from './src/sources/fetch';

async function test() {
  const url = 'https://wtr-lab.com/_next/static/chunks/f887ed0e2019e334.js';
  const res = await proxiedFetch(url);
  const text = await res.text();
  
  let pos = 0;
  while ((pos = text.indexOf('/api/reader/get', pos)) !== -1) {
    console.log("--- Occurrence of /api/reader/get in f887 ---");
    console.log(text.slice(Math.max(0, pos - 150), pos + 300));
    pos += 15;
  }
}
test();
