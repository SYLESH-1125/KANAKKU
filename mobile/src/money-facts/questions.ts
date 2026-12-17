export const questions = ['SUMMARY', 'OWED', 'BEST', 'UNPROVEN', 'NEXT', 'SCORE'] as const;
export type Question = (typeof questions)[number];

// Looked for in this order, so "next month" is not taken for "this month". Parts of words are
// enough: Tamil and Hindi add endings to them.
const words: [Question, string[]][] = [
  ['SCORE', ['score', 'credit', 'loan', 'மதிப்பெண்', 'கடன்', 'स्कोर', 'लोन', 'कर्ज़']],
  ['OWED', ['owe', 'collect', 'receivable', 'pending', 'due', 'தர வேண்டு', 'பாக்கி', 'வர வேண்டிய', 'लेने', 'बाकी', 'उधार']],
  ['UNPROVEN', ['proof', 'prove', 'evidence', 'confirm', 'சான்று', 'சான்றி', 'सबूत']],
  ['NEXT', ['next', 'forecast', 'future', 'will i', 'அடுத்த', 'முன்கணி', 'अगले', 'अगला', 'अनुमान']],
  ['BEST', ['best', 'highest', 'most', 'சிறந்த', 'அதிக', 'सबसे', 'अच्छा']],
  ['SUMMARY', ['month', 'summar', 'earn', 'spen', 'income', 'expense', 'left', 'profit', 'business', 'மாத', 'வருமான', 'செலவு', 'மீத', 'महीन', 'कमा', 'खर्च', 'बच']],
];

/** The question someone means, from the words they typed. Null when nothing is recognised. */
export function findQuestion(text: string): Question | null {
  const typed = text.toLowerCase();
  return words.find(([, parts]) => parts.some((part) => typed.includes(part)))?.[0] ?? null;
}
