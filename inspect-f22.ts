import { proxiedFetch } from './src/sources/fetch';

async function test() {
  const url = 'https://wtr-lab.com/_next/static/chunks/f227fa26297faf1b.js';
  const res = await proxiedFetch(url);
  const text = await res.text();
  
  console.log("Searching for post or get in reader...");
  const readerMatches = text.match(/\/api\/reader\/[a-zA-Z0-9_\-\/]+/g) || [];
  console.log("Reader APIs:", Array.from(new Set(readerMatches)));
  
  // Find where chapter text / body / paragraphs are received or stored
  let pos = text.indexOf('/api/reader/task');
  if (pos !== -1) {
    console.log("--- Task API Context ---");
    console.log(text.slice(Math.max(0, pos - 200), pos + 300));
  }
}
test();
