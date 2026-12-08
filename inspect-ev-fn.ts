import { proxiedFetch } from './src/sources/fetch';

async function test() {
  const url = 'https://wtr-lab.com/_next/static/chunks/f227fa26297faf1b.js';
  const res = await proxiedFetch(url);
  const text = await res.text();
  
  let pos = text.indexOf('async function eV(');
  if (pos === -1) pos = text.indexOf('function eV(');
  if (pos !== -1) {
    console.log(text.slice(pos, pos + 1000));
  }
}
test();
