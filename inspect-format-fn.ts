import { proxiedFetch } from './src/sources/fetch';

async function test() {
  const url = 'https://wtr-lab.com/_next/static/chunks/f227fa26297faf1b.js';
  const res = await proxiedFetch(url);
  const text = await res.text();
  
  let pos = text.indexOf('FormatReaderApiResponse');
  while (pos !== -1) {
    console.log("--- Occurrence of FormatReaderApiResponse ---");
    console.log(text.slice(Math.max(0, pos - 100), pos + 600));
    pos = text.indexOf('FormatReaderApiResponse', pos + 25);
  }
}
test();
