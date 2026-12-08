const fs = require('fs');

let ndv = fs.readFileSync('src/views/NovelDetailsView.tsx', 'utf8');

const target = `) : error ? (
            <div className="text-center py-10 text-red-400"> 
              {error}
            </div>
          ) : sortedChapters.length > 0 ? (`

const replacement = `) : error ? (
            <div className="text-center py-10 text-red-400 flex flex-col items-center gap-4"> 
              <p>{error}</p>
              {error.includes('Cloudflare') && (
                <button 
                  onClick={() => window.dispatchEvent(new Event('open-bypass-modal'))}
                  className="px-6 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold transition-all"
                >
                  تخطي حماية Cloudflare
                </button>
              )}
            </div>
          ) : sortedChapters.length > 0 ? (`

ndv = ndv.replace(target, replacement);

fs.writeFileSync('src/views/NovelDetailsView.tsx', ndv);
