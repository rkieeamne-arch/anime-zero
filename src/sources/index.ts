import { azoraflySourceHandler } from './azorafly';
import { genericSourceHandler } from './generic';
import { rocksMangaSourceHandler } from './rocksmanga';
import { mangatukSourceHandler } from './mangatuk';
import { webtoonsSourceHandler } from './webtoons';
import { lunarMangaSourceHandler } from './lunarmanga';
import { despairSourceHandler } from './despair';

export const sources = {
  azorafly: azoraflySourceHandler,
  generic: genericSourceHandler,
  rocksmanga: rocksMangaSourceHandler,
  mangatuk: mangatukSourceHandler,
  webtoons: webtoonsSourceHandler,
  lunarmanga: lunarMangaSourceHandler,
  lunarx: lunarMangaSourceHandler,
  'lunarx-manga': lunarMangaSourceHandler,
  despair: despairSourceHandler,
};

export type SourceId = keyof typeof sources;
export * from './types';
