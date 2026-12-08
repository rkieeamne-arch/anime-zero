const fs = require('fs');
let ndv = fs.readFileSync('src/views/NovelDetailsView.tsx', 'utf8');

ndv = ndv.replace(
  "              <p className=\"text-red-400 font-bold mb-4\">{error}</p>\n              <button",
  "              <p className=\"text-red-400 font-bold mb-4\">{error}</p>\n              {error.includes('Cloudflare') && (\n                <button \n                  onClick={() => window.dispatchEvent(new Event('open-bypass-modal'))}\n                  className=\"mb-4 ml-3 px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold transition-all\"\n                >\n                  تخطي حماية Cloudflare\n                </button>\n              )}\n              <button"
);

fs.writeFileSync('src/views/NovelDetailsView.tsx', ndv);
