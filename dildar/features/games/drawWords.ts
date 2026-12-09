/** Words for Draw & Guess (Sorani + English). The drawer picks one secretly. */
import type { Bi } from './dateNights';

const w = (ckb: string, en: string): Bi => ({ ckb, en });

export const DRAW_WORDS: { id: string; text: Bi }[] = [
  ['پشیلە', 'cat'], ['دار', 'tree'], ['ماڵ', 'house'], ['خۆر', 'sun'], ['مانگ', 'moon'], ['گوڵ', 'flower'],
  ['دڵ', 'heart'], ['فڕۆکە', 'airplane'], ['ماچ', 'kiss'], ['ئەنگوستیلە', 'ring'], ['جێگا', 'bed'], ['قاوە', 'coffee'],
  ['چا', 'tea'], ['باران', 'rain'], ['بەفر', 'snow'], ['چیا', 'mountain'], ['دەریا', 'sea'], ['کەشتی', 'boat'],
  ['ئۆتۆمبێل', 'car'], ['مۆبایل', 'phone'], ['کامێرا', 'camera'], ['کلیل', 'key'], ['کتێب', 'book'], ['گیتار', 'guitar'],
  ['بالۆن', 'balloon'], ['چەتر', 'umbrella'], ['کێک', 'cake'], ['سێو', 'apple'], ['باڵندە', 'bird'], ['ماسی', 'fish'],
  ['ئەستێرە', 'star'], ['کڵاو', 'hat'], ['پێڵاو', 'shoe'], ['عەینەک', 'glasses'], ['کاتژمێر', 'clock'], ['دەرگا', 'door'],
  ['پردێک', 'bridge'], ['مووشەک', 'rocket'], ['تاج', 'crown'], ['مۆم', 'candle'], ['گوڵە سوور', 'rose'], ['دیاری', 'gift'],
  ['باوەش', 'hug'], ['پیتزا', 'pizza'], ['قفڵ', 'lock'], ['ئایسکرێم', 'ice cream'], ['قەڵا', 'castle'], ['ڕەنگینکەوان', 'rainbow'],
].map(([ckb, en], i) => ({ id: `s:dw:${i + 1}`, text: w(ckb, en) }));
