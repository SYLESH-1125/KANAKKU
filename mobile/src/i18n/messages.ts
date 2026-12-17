import { en } from './en';
import { hi } from './hi';
import { ta } from './ta';

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;

export const messages = { ta, hi, en };
export type Language = keyof typeof messages;

/** Each language is named in its own script, so people can always find theirs. */
export const languages: { code: Language; name: string }[] = [
  { code: 'ta', name: 'தமிழ்' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'en', name: 'English' },
];
