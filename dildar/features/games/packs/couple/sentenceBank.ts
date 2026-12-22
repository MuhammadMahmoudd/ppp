/** Finish My Sentence starters (pure data). */
import type { Localized } from '../../packText';

export type Starter = { id: string; flirty: boolean; text: Localized };

const mk = (prefix: string, flirty: boolean, raw: [string, string][]): Starter[] =>
  raw.map(([ckb, en], i) => ({ id: `${prefix}${i + 1}`, flirty, text: { ckb, en } }));

const SWEET: [string, string][] = [
  ['ئەوەی زۆرترین بیرم دێت لە تۆ…', 'The thing I miss most about you is…'],
  ['یەکەم جار کە بینیمت، هەستم کرد…', 'The first time I saw you, I felt…'],
  ['کاتێک پێدەکەنیت، من…', 'When you laugh, I…'],
  ['ئەگەر ئێستا لای من بیت، یەکەم شت…', 'If you were here right now, the first thing I would do is…'],
  ['ئەو شتەی لە تۆدا زۆرترین خۆشم دەوێت…', 'The thing I love most about you is…'],
  ['باشترین یادگاریم لەگەڵ تۆ…', 'My favorite memory with you is…'],
  ['هەموو بەیانییەک بیر لەوە دەکەمەوە کە…', 'Every morning I think about…'],
  ['وا هەست دەکەم تۆ…', 'You make me feel…'],
  ['ئەوەی لە دەنگتدا خۆشمە…', 'What I love about your voice is…'],
  ['ڕۆژێک کە پێکەوە بین، دەمەوێت…', 'On the day we finally live together, I want us to…'],
  ['کاتێک بیرت دەکەم، من…', 'When I miss you, I…'],
  ['لە ڕۆژە قورسەکاندا، تۆ…', 'On hard days, you…'],
  ['ئەو شتەی هەرگیز بیرم ناچێتەوە لە تۆ…', 'Something about you I will never forget is…'],
  ['ئەگەر بتوانم یەک ڕۆژ لەگەڵت بم، دەمەوێت…', 'If I had one perfect day with you, we would…'],
  ['زەردەخەنەکەت وام لێدەکات…', 'Your smile makes me…'],
  ['ئەوەی فێری کردووم تۆ…', 'You have taught me…'],
  ['ئەو کاتەی زۆر شانازیم پێوە کردی…', 'The moment I felt proudest of you was…'],
  ['یەکەم شت کە لە تۆ سەرنجی ڕاکێشام…', 'The first thing that caught my attention about you was…'],
  ['ئەگەر کاتی دووری کۆتایی بێت، من…', 'When the distance finally ends, I will…'],
  ['ئەو گۆرانییەی بیرت دەخاتەوە…', 'The song that reminds me of you is…'],
  ['شەوانە کاتێک نانووم، بیر لەوە دەکەمەوە…', 'At night before sleep I often think about…'],
  ['ئەو شتە بچووکەی تۆ دەیکەیت و پێی خۆشحاڵم…', 'A small thing you do that makes me happy is…'],
  ['ئەگەر بتوانم دیارییەک بۆ تۆ بنێرم، دەبێت…', 'If I could send you any gift right now, it would be…'],
  ['ئەو شوێنەی دەمەوێت لەگەڵت بیبینم…', 'A place I dream of seeing with you is…'],
  ['وشەیەک کە تۆی پێ وەسف دەکەم…', 'One word that describes you is…'],
  ['کاتێک تەلەفۆنەکەم دەنگ دەکات و تۆیت، من…', 'When my phone lights up with your name, I…'],
  ['ئەو خواردنەی دەمەوێت بۆت دروست بکەم…', 'The meal I want to cook for you is…'],
  ['بۆ من خۆشەویستی یانی…', 'To me, love means…'],
  ['ئەوەی لە ژیانی ڕۆژانەمدا دەمەوێت تۆ ببینیت…', 'Something from my daily life I wish you could see is…'],
  ['ئەو کاتەی بەبێ تۆ زۆر تەنیا بووم…', 'The time I missed you most was…'],
  ['ئەگەر یەک وشە بۆ داهاتووی ئێمە بنووسم…', 'If I wrote one sentence about our future, it would be…'],
  ['ئەوەی دەتوانم ببمە بۆ تۆ…', 'Something I always want to be for you is…'],
  ['لەگەڵ تۆ ئارام دەبم چونکە…', 'I feel calm with you because…'],
  ['ئەو شتەی پێکەوە سەیر بکەین…', 'Something I want us to watch together is…'],
  ['ئەگەر شەو بەخێرێکی تایبەت بۆ تۆ بنووسم…', 'My perfect goodnight message to you would say…'],
  ['ئەو ڕۆژەی هەرگیز لەبیرم ناچێت…', 'A day with you I will never forget is…'],
  ['کاتێک بیرم لە ئایندە دەکەمەوە، تۆ…', 'When I think about the future, you…'],
  ['ئەو شتەی لێت فێرم بوو…', 'Something I have learned from you is…'],
  ['ئاواتێکم هەیە کە…', 'One wish I have for us is…'],
  ['ئەو گاڵتەیەی بیری دەکەمەوە و پێدەکەنم…', 'An inside joke of ours that still makes me smile is…'],
  ['ئەگەر دەرگا بکرێتەوە و تۆ لە پشتیەوە بیت…', 'If you knocked on my door right now, I would…'],
  ['ئەو شتەی لە دڵمە و کەمتر دەیڵێم…', 'Something in my heart I do not say enough is…'],
  ['ئەو بۆنەی بیرم دەخاتەوە لە تۆ…', 'A smell that reminds me of you is…'],
  ['کاتێک دڵتەنگم، قسەکانی تۆ…', 'When I feel down, your words…'],
  ['لە سەفەرێکی هاوبەشدا دەمەوێت…', 'On a trip together, I want us to…'],
  ['ئەو کاتەی بەیانی بە دەنگی تۆ دەستپێدەکات…', 'Mornings that start with you feel…'],
  ['ئەو کارەی پێکەوە بیکەین ڕۆژێک…', 'Something silly I want us to do together one day is…'],
  ['ئەو وشەیەی لە دڵمدایە بۆ تۆ…', 'The sentence I wish I could whisper to you is…'],
  ['ئەگەر یەک شت بگۆڕم لە دووریمان…', 'If I could change one thing about the distance, it would be…'],
  ['سوپاست دەکەم چونکە…', 'Thank you for…'],
];

const FLIRTY: [string, string][] = [
  ['ئەگەر ئێستا لە نزیکم بیت، دەمەوێت…', 'If you were next to me right now, I would want to…'],
  ['ئەو شتەی لە ماچەکانت دەمەوێت…', 'What I love most about kissing you is…'],
  ['کاتێک بیر لە شەوی دیدارمان دەکەمەوە…', 'When I think about our first night together, I imagine…'],
  ['ئەو شتەی لە جەستەتدا زۆر دڵمی دەبات…', 'The thing about you I find most attractive is…'],
  ['ئەگەر چرپەیەکم بۆ بکەیت، دەمەوێت بڵێیت…', 'If you whispered in my ear, I would want you to say…'],
  ['ئەو جلەی دەمەوێت لەبەرت بیبینم…', 'The outfit I would love to see you in is…'],
  ['کاتێک دەستت دەگرم، من…', 'When I hold your hand, I…'],
  ['ئەو کاتەی دڵم بە خێرایی لێیدا لەبەر تۆ…', 'The moment my heart raced because of you was…'],
  ['شەوێک لە ئامێزتدا، دەمەوێت…', 'A night in your arms, I would want…'],
  ['ئەو شتەی گاڵتەجاڕانە دەمەوێت بیکەم لەگەڵت…', 'Something playful I want to try with you is…'],
  ['کاتێک نیگات دەکەم و تۆ نازانیت، من…', 'When I look at you and you do not notice, I…'],
  ['ئەو شوێنەی دەمەوێت تێیدا ماچت بکەم…', 'The place I want to kiss you most is…'],
  ['ئەگەر یەک شەو لەگەڵ تۆ بم، یەکەم شت…', 'If I had you for one night, the first thing I would do is…'],
  ['ئەو وشانەی کە ڕووم سوور دەکەن…', 'The words from you that make me blush are…'],
  ['ئەو بۆنەی تۆ وام لێدەکات…', 'Your scent makes me…'],
  ['ئەگەر بتوانم یەک ماچ بنێرم، دەیخەمە سەر…', 'If I could send you one kiss right now, I would put it on your…'],
  ['ئەو ئارەزووەی شەرم دەکەم بیڵێم…', 'Something I am a little shy to admit is…'],
  ['لە دووربوونماندا زۆرترین ئارەزووم بۆ…', 'What I crave most while we are apart is…'],
  ['کاتێک دەنگی تۆ دەبیستم لە شەودا…', 'When I hear your voice late at night, I…'],
  ['ئەو شتەی لە ڕووخسارتدا دڵم دەبات…', 'The thing in your face that gets me every time is…'],
  ['دەمەوێت بە ئامێزێک دەست پێبکەین کە…', 'I want us to start with a hug that…'],
  ['ئەو کاتەی لێم نزیک دەبیتەوە، من…', 'When you lean in close, I…'],
  ['شەوێکی ڕۆمانسی لەگەڵ تۆ…', 'A romantic night with you would be…'],
  ['ئەگەر تۆ سەرم بپشکنیت…', 'If you ran your fingers through my hair, I would…'],
  ['ئەو ناوە شیرینەی دەمەوێت پێم بڵێیت…', 'The pet name I secretly want you to call me is…'],
];

export const STARTERS_SWEET: Starter[] = mk('s', false, SWEET);
export const STARTERS_FLIRTY: Starter[] = mk('f', true, FLIRTY);
export const STARTERS_ALL: Starter[] = [...STARTERS_SWEET, ...STARTERS_FLIRTY];
const BY_ID = new Map(STARTERS_ALL.map((s) => [s.id, s]));
export const starterById = (id: string): Starter | undefined => BY_ID.get(id);
