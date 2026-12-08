import fs from 'fs';

const html = fs.readFileSync('wtr.html', 'utf-8');
const regex = /<script>self\.__next_f\.push\(\[1,"([^"]+)"\]\)<\/script>/g;
let match;
while ((match = regex.exec(html)) !== null) {
  let content = match[1];
  // content is escaped string
  content = content.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  if (content.includes('palace')) {
    console.log(content.substring(0, 300));
  }
}
