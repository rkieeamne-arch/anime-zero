import cloudscraper from 'cloudscraper';

cloudscraper.get('https://freewebnovel.com/search?searchkey=emperors+domination').then(console.log).catch(console.error);
