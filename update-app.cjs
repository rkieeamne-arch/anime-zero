const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf8');

// replace NovelScraperView with NovelsView and NovelDetailsView
content = content.replace("import NovelScraperView from './views/NovelScraperView';", 
  "import NovelsView from './views/NovelsView';\nimport NovelDetailsView from './views/NovelDetailsView';");

// find currentView === 'novels'
content = content.replace("<NovelScraperView />", `
          {selectedManhuaId ? (
            <NovelDetailsView 
              manhua={manhuas.find(m => m.id === selectedManhuaId) || { id: selectedManhuaId, title: 'تحميل...', type: 'novel' }}
              onBack={() => setSelectedManhuaId(null)}
            />
          ) : (
            <NovelsView 
              onSelectManhua={(id, manhua) => {
                if (!manhuas.find(m => m.id === manhua.id)) {
                  setManhuas(prev => [...prev, manhua]);
                }
                setSelectedManhuaId(id);
              }}
            />
          )}
`);

fs.writeFileSync('src/App.tsx', content);
