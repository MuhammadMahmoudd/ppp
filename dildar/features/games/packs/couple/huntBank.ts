/** Photo Scavenger Hunt prompts (pure data, sweet only). */
import type { Localized } from '../../packText';

export type HuntPrompt = { id: string; text: Localized };

const RAW: [string, string][] = [
  ['شتێکی سوور', 'Something red'],
  ['دیمەنی ئێستات لە پەنجەرەوە', 'Your view right now'],
  ['ئەوەی ئێستا دەیخۆیت', 'What you are eating right now'],
  ['پێلاوەکانت', 'Your shoes'],
  ['شتێکی شین', 'Something blue'],
  ['خواردنەوەی ئێستات', 'Your drink right now'],
  ['شتێک کە بیرت دەخاتەوە لە ئێمە', 'Something that reminds you of us'],
  ['دەستەکانت', 'Your hands'],
  ['ڕووناکی خۆر یان ئاسمان', 'The sky or the sunlight'],
  ['گەورەترین شت لەم ژوورەدا', 'The biggest thing in the room'],
  ['بچووکترین شت لەسەر مێزەکەت', 'The smallest thing on your desk'],
  ['شتێکی گرد', 'Something round'],
  ['گیایەک یان گوڵێک', 'A plant or a flower'],
  ['جێگاکەت', 'Your bed'],
  ['کەلوپەلێکی دڵخوازت', 'Your favorite object at home'],
  ['شتێکی زەرد', 'Something yellow'],
  ['شتێکی سەوز', 'Something green'],
  ['کتێبێک یان دەفتەرێک', 'A book or a notebook'],
  ['کوپی چا یان قاوەکەت', 'Your cup of tea or coffee'],
  ['شتێک کە پێکەنینت دێنێت', 'Something that makes you smile'],
  ['ڕووخسارێکی گاڵتەجاڕی', 'Your silliest face'],
  ['پەتوو و سەرین', 'Your blanket and pillow'],
  ['شتێکی کۆن', 'Something old'],
  ['شتێکی نوێ', 'Something new'],
  ['ڕێگایەک کە ڕۆژانە پێیدا دەڕۆیت', 'The road you walk every day'],
  ['خواردنێکی دڵخوازت', 'Your favorite snack'],
  ['شتێکی نەرم', 'Something soft'],
  ['شتێکی بریقەدار', 'Something shiny'],
  ['جلەکەی ئەمڕۆت', 'Your outfit today'],
  ['ئەو شتەی ئێستا لە دەستتایە', 'Whatever is within arm’s reach'],
  ['سێبەرێک', 'A shadow'],
  ['دەرگای ماڵەکەت', 'Your front door'],
  ['شتێکی هەڵواسراو لەسەر دیوار', 'Something hanging on your wall'],
  ['ئاسمان لەسەر سەرت', 'The sky above you'],
  ['پێڵاوی پێلەپیانەکەت یان پێخاوسەکەت', 'Your slippers or your socks'],
  ['شتێک کە ڕەنگی خۆشەویستی هەیە', 'Something pink or red like love'],
  ['ئەو شوێنەی لێی دانیشتوویت', 'The spot where you are sitting'],
  ['شتێک بۆ ئەوەی بە دیاری بۆ من بنێریت', 'Something you would send me as a gift'],
  ['ئەستێرە یان مانگ', 'The moon or the stars'],
  ['وێنەیەکی خۆت بە زەردەخەنە', 'A photo of you smiling'],
  ['چێشتخانەکەت', 'Your kitchen'],
  ['شتێک کە ئاوی تێدایە', 'Something with water in it'],
  ['شتێکی بە خەت خەت', 'Something with stripes'],
  ['کاتژمێر یان کاتی ئێستا', 'A clock showing the time right now'],
  ['ئەو شتەی هەموو ڕۆژێک بەکاری دەهێنیت', 'The thing you use every single day'],
];

export const HUNT_PROMPTS: HuntPrompt[] = RAW.map(([ckb, en], i) => ({ id: `p${i + 1}`, text: { ckb, en } }));
const BY_ID = new Map(HUNT_PROMPTS.map((p) => [p.id, p]));
export const huntPromptById = (id: string): HuntPrompt | undefined => BY_ID.get(id);
