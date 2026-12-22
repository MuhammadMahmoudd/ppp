/** Story Builder opening lines (pure data). */
import type { Localized } from '../../packText';

export type Opening = { id: string; text: Localized };

const RAW: [string, string][] = [
  ['شەوێک باران دەبارا کاتێک ڕووناکی فەنەری کۆن خۆی بەخۆی هەڵبوو…', 'It was raining the night the old lighthouse light switched on by itself…'],
  ['لە ناو سندوقێکی کۆن نامەیەکم دۆزییەوە کە ناوی ئێمەی لەسەر نووسرابوو…', 'In an old box in the attic we found a letter with both our names on it…'],
  ['لە فڕۆکەخانە هەردووکمان هەمان جانتامان هەڵگرتەوە…', 'At the airport we both picked up the same suitcase…'],
  ['یەکەم ڕۆژی پێکەوە بوونمان لە شارێکی نەناسراو دەستی پێکرد…', 'Our first day together started in a city neither of us knew…'],
  ['پشیلەیەکی ئاسمانی لە پەنجەرەکەمەوە هاتە ژوورەوە…', 'A small cat with a map on its collar jumped through our window…'],
  ['کاتژمێرەکە لە نیوەشەو وەستا، بەڵام هەموو شتێک دەستی پێکرد…', 'The clock stopped at midnight, and that is when everything began…'],
  ['لە کەنارەکەدا بوتڵێکی کۆن دۆزرایەوە…', 'A bottle washed up on the beach with a tiny key inside…'],
  ['گوندەکە ساڵانێک بوو بێدەنگ بوو، تا ئەو شەوەی…', 'The village had been silent for years, until the night…'],
  ['ئێمە دوو کەس بووین لەسەر شەمەندەفەرێکی بەڕێوە، کە نەمانزانی بۆ کوێ دەڕوات…', 'We were two strangers on a train that did not appear on any timetable…'],
  ['لە ناو بەفرەکەدا شوێنپێیەکمان بینی کە بە ڕێگایەکی نوێدا دەڕۆیشت…', 'In the fresh snow we found a trail of footprints leading somewhere new…'],
  ['ڕۆژێک لە خەو هەستام و هەموو ڕەنگەکان گۆڕابوون…', 'One morning I woke up and every color in the world had shifted…'],
  ['کەسێک لە خوارەوە لەسەر دەرگا دەستی لێدا و کەس نەبوو…', 'Someone knocked at the door, but nobody was there, only a golden envelope…'],
  ['کۆمپیوتەرەکەم نامەیەکی لە داهاتووەوە پێگەیشت…', 'My laptop showed a message sent from ten years in the future…'],
  ['لە بازاڕی کۆن دوکانێک بوو کە تەنها شەو دەکرایەوە…', 'In the old bazaar there was a shop that only opened at night…'],
  ['ئاسمان شەوێک پڕ بوو لە ئەستێرەی بەتاڵ…', 'One night the sky was full of falling stars that all landed in our garden…'],
  ['ئێمە لە شاخەکەدا ڕێگامان ون کرد، بەڵام کۆخێکمان دۆزییەوە…', 'We got lost on the mountain and found a cabin with the lights already on…'],
  ['ئەوەی لە سەفەرنامەکەدا نووسرابوو ڕاست دەرچوو…', 'The diary we found predicted everything that happened next…'],
  ['لە ماڵە نوێکەماندا ژوورێک هەبوو کە لە نەخشەدا نەبوو…', 'In our new house there was a room that was not on any floor plan…'],
  ['بۆ یەکەم جار ڤیدیۆ کۆڵمان کرد و شاشەکە گۆڕا بۆ دەرگایەک…', 'On our video call the screen suddenly turned into a door…'],
  ['دایکی کۆن بۆی گێڕامەوە چیرۆکێکی لەبیرکراو…', 'Grandmother once told us a story she had never told anyone…'],
  ['ماشێنەکە لە ڕێگادا وەستا و لە ئاسمانەوە ژەنینێک بیستمان…', 'Our car broke down in the middle of nowhere, and music started playing from the sky…'],
  ['لە ئاهەنگێکدا هەردووکمان هەمان کاتژمێرمان دەستکەوت…', 'At a wedding we both caught a tiny glowing lantern…'],
  ['دوورگەیەکی بچووک لەسەر ئاو دەرکەوت کە هیچ کەس نەیدەزانی…', 'A tiny island appeared on the lake that no map had ever shown…'],
  ['ئەو شەوە پێم گوت نهێنییەکم هەیە…', 'That night I told you I had a secret, and you said you did too…'],
  ['لە قاوەخانەیەکدا پیاوێکی کۆن نەخشەیەکی دایە دەستمان…', 'In a small café an old man slid a hand-drawn map across the table…'],
  ['هەموو ڕۆژێک لە هەمان کاتدا، ئاوێنەکە لەگەڵمان قسەی دەکرد…', 'Every evening at the same minute, the mirror in the hall started to hum…'],
];

export const OPENINGS: Opening[] = RAW.map(([ckb, en], i) => ({ id: `o${i + 1}`, text: { ckb, en } }));
const BY_ID = new Map(OPENINGS.map((o) => [o.id, o]));
export const openingById = (id: string): Opening | undefined => BY_ID.get(id);
