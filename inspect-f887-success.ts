import { proxiedFetch } from './src/sources/fetch';

async function test() {
  const url = 'https://wtr-lab.com/_next/static/chunks/f887ed0e2019e334.js';
  const res = await proxiedFetch(url);
  const text = await res.text();
  
  let pos = text.indexOf('let u=await (0,l.post)("/api/reader/get",d);');
  if (pos !== -1) {
    console.log(text.slice(pos, pos + 1200));
  }
}
test();
