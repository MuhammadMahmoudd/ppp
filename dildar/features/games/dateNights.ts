/** Long-distance date-night plans (bundled, Sorani + English, no spicy content). */
export type Bi = { ckb: string; en: string };
export type DatePlan = { id: string; emoji: string; title: Bi; blurb: Bi; minutes: number; steps: Bi[]; questions?: Bi[] };

const b = (ckb: string, en: string): Bi => ({ ckb, en });

export const DATE_QUESTIONS: Bi[] = [
  b('ئەم هەفتەیە چ ساتێکت هەبوو کە ویستت لەگەڵ من هاوبەشی بکەیت؟', 'What moment this week did you want to share with me?'),
  b('لە شێوازی قسەکردنمان چی لە هەمووی زیاتر بەلاتەوە گرنگە؟', 'What do you value most in the way we talk?'),
  b('ترسێکت هەیە کە کەم بە دەنگ دەیڵێیت؟', 'What is a fear you rarely say out loud?'),
  b('حەز دەکەیت لە دە ساڵی داهاتوودا ئێمە چۆن بین؟', 'What do you want us to be like in ten years?'),
  b('کام خووی بچووکی من وات لێدەکات هەست بە خۆشەویستی بکەیت؟', 'Which small habit of mine makes you feel loved?'),
  b('کەی هەست دەکەیت زیاتر خۆتیت؟', 'When do you feel most like yourself?'),
  b('یەکشەممەیەکی ئاسایی و تەواو لەگەڵ من چۆن دەبێت؟', 'What would a perfect ordinary Sunday with me look like?'),
  b('کام بیرەوەرییمان بۆ هەمیشە هەڵدەگریت؟', 'Which memory of ours would you keep forever?'),
  b('ئەم مانگە چی پێویست بوو بیبیستیت؟', 'What did you need to hear this month?'),
  b('چ شتێک دەتەوێت پێکەوە فێری ببین؟', 'What is something you want us to learn together?'),
  b('چۆن دەتوانم لە دوورەوە باشتر پشتگیریت بکەم؟', 'How can I support you better from far away?'),
  b('بۆ ڕۆژی بینینەوەمان زیاتر بە چی دڵخۆشیت؟', 'What are you most excited about on the day we reunite?'),
];

export const DATE_PLANS: DatePlan[] = [
  {
    id: 'cook', emoji: '🍝', minutes: 90,
    title: b('شێوی هاوبەش', 'Cook the same dinner'),
    blurb: b('هەمان خواردن لە دوو چێشتخانەی جیاواز دروست دەکەین.', 'Cook the same meal in two different kitchens.'),
    steps: [
      b('پێکەوە ڕێچکەیەک هەڵبژێرن', 'Pick a recipe together'),
      b('پێداویستییەکان ئامادە بکەن لەسەر ڤیدیۆ', 'Prep the ingredients on video'),
      b('لە کاتی لێنانەکەدا قسە بکەن و پێبکەنن', 'Cook while chatting and laughing'),
      b('مێزەکە ڕازێننەوە، مۆمێک داگیرسێنن', 'Set the table and light a candle'),
      b('پێکەوە بخۆن و پیاڵەیەک بۆ یەکتر بەرز بکەنەوە', 'Eat together and raise a glass to each other'),
    ],
  },
  {
    id: 'movie', emoji: '🎬', minutes: 120,
    title: b('فیلمی هاوکات', 'Movie night in sync'),
    blurb: b('فیلمێک لە یەک ساتدا دەست پێدەکەین.', 'Press play on the same film at the same second.'),
    steps: [
      b('فیلمێک هەڵبژێرن', 'Choose a film'),
      b('٣-٢-١ و پێکەوە دوگمەی پەخش بدەنەوە', 'Count 3-2-1 and press play together'),
      b('لە ناوەڕاستدا بوەستن و باسی هەستەکانتان بکەن', 'Pause halfway and share how it feels'),
      b('لە کۆتاییدا دیمەنی دڵخوازتان بۆ یەکتر بگێڕنەوە', 'At the end, tell each other your favorite scene'),
    ],
  },
  {
    id: 'stars', emoji: '✨', minutes: 30,
    title: b('ئەستێرەبینین', 'Stargazing together'),
    blurb: b('هەردووکمان سەیری هەمان ئاسمان دەکەین، با دوور بین.', 'Look at the same sky, even from far away.'),
    steps: [
      b('بچنە دەرەوە یان لە پەنجەرە نزیک ببنەوە', 'Step outside or go to a window'),
      b('بڵێن چی دەبینن و شتێک دۆزنەوە', 'Tell each other what you see'),
      b('مانگ بدۆزنەوە و ئارەزوویەک بکەن', 'Find the moon and make a wish'),
      b('بە چپە بڵێن لە سەردانی داهاتوودا چیتان دەوێت', 'Whisper what you hope for on the next visit'),
    ],
  },
  {
    id: 'questions', emoji: '💬', minutes: 60, questions: DATE_QUESTIONS,
    title: b('پرسیارە قووڵەکان', 'Deep questions'),
    blurb: b('پرسیار بە نۆرە، تا یەکتر باشتر بناسین.', 'Take turns with questions that bring you closer.'),
    steps: [
      b('مۆمێک دابگیرسێنن و مۆبایلەکانتان بێدەنگ بکەن', 'Light a candle and silence other notifications'),
      b('پرسیارێک بخوێننەوە و هەردووکتان وەڵام بدەنەوە', 'Read a question and both answer it'),
      b('بە دەنگێکی نەرم و بێ پەلە گوێ بگرن', 'Listen softly, without rushing'),
      b('لانیکەم شەش پرسیار بڕۆن', 'Go through at least six questions'),
    ],
  },
  {
    id: 'letters', emoji: '✉️', minutes: 45,
    title: b('نامەی ئێوارە', 'Write each other a letter'),
    blurb: b('دە خولەک بێدەنگ دەنووسین، دواتر بۆ یەکتر دەخوێنینەوە.', 'Ten silent minutes of writing, then read it aloud.'),
    steps: [
      b('دە خولەک بێدەنگ بنووسن', 'Write for ten minutes in silence'),
      b('نامەکەتان بەدەنگ بۆ یەکتر بخوێننەوە', 'Read your letters aloud to each other'),
      b('وێنەی نامەکە بنێرن', 'Send a photo of the letter'),
      b('لە بەشی نزیکایەتیدا نامەیەکی داخراو بۆ داهاتوو دروست بکەن', 'Seal one as a locked letter in Closeness'),
    ],
  },
  {
    id: 'walk', emoji: '🚶', minutes: 40,
    title: b('پیاسەی ڤیدیۆیی', 'Walk together'),
    blurb: b('بە مۆبایل لە دەستدا پیاسە دەکەین، وەک ئەوەی لە تەنیشت یەکتر بین.', 'Walk with the phone in hand, as if side by side.'),
    steps: [
      b('هەریەکەتان ڕێگایەکی پیاسە هەڵبژێرن', 'Each pick a route for the walk'),
      b('شوێنەکانتان بە یەکتر پیشان بدەن', 'Show each other the places you pass'),
      b('وێنەیەک بگرن بۆ ئەو شتەی بیرتان دەخاتەوە', 'Take a photo of something that reminds you of each other'),
      b('بە خواردنەوەیەکی گەرم کۆتایی بێنن', 'End with something warm to drink'),
    ],
  },
  {
    id: 'playlist', emoji: '🎧', minutes: 45,
    title: b('ئاوازی یەکتر', 'Playlist swap'),
    blurb: b('هەریەکەمان سێ گۆرانی هەڵدەبژێرین و بۆ یەکتری دەگێڕینەوە.', 'Each pick three songs and explain why.'),
    steps: [
      b('هەریەکەتان سێ گۆرانی هەڵبژێرن', 'Each pick three songs'),
      b('بڵێن بۆچی ئەو گۆرانییانەتان هەڵبژاردووە', 'Say why you chose them'),
      b('پێکەوە گوێیان لێبگرن و سەمایەک بکەن', 'Listen together and dance a little'),
      b('لیستێکی هاوبەش دروست بکەن', 'Save them as a shared playlist'),
    ],
  },
  {
    id: 'cozy', emoji: '🕯️', minutes: 60,
    title: b('ئێوارەی ئارام', 'Cozy self-care night'),
    blurb: b('ئێوارەیەکی هێمن: چا، ڕووناکی کەم و قسەی نەرم.', 'A calm evening: tea, low lights and gentle talk.'),
    steps: [
      b('چایەک یان خواردنەوەیەکی گەرم ئامادە بکەن', 'Prepare tea or a warm drink'),
      b('ڕووناکی کەم بکەنەوە و مۆسیقایەکی نەرم دابنێن', 'Dim the lights and put on soft music'),
      b('بە هێوری باسی ڕۆژەکەتان بکەن', 'Talk through your day slowly'),
      b('بە «شەو باش»ێکی درێژ کۆتایی بێنن', 'End with a long, warm good night'),
    ],
  },
  {
    id: 'future', emoji: '🗺️', minutes: 60,
    title: b('پلانی داهاتوو', 'Plan our future'),
    blurb: b('خەون و پلانەکانمان بۆ بینینەوەی داهاتوو دەنووسین.', 'Write down dreams and plans for the next reunion.'),
    steps: [
      b('سەفەرێک هەڵبژێرن کە دەتانەوێت', 'Pick a trip you want to take'),
      b('پێنج خەونی هاوبەش بنووسن', 'List five shared dreams'),
      b('بودجە و کاتێکی لەبار دیاری بکەن', 'Sketch a rough budget and a date'),
      b('بەڵێنێکی بچووک بۆ یەکتر بدەن', 'Make one small promise to each other'),
    ],
  },
];

export const planById = (id: string | null | undefined): DatePlan | null => DATE_PLANS.find((p) => p.id === id) ?? null;
