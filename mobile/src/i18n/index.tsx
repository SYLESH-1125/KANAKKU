import { getLocales } from 'expo-localization';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';

import { useSession } from '@/account/session';
import { fromDay, type Day, type Month } from '@/utils/dates';
import { getSetting, saveSetting } from '@/utils/settings';

import { messages, type Language, type MessageKey } from './messages';

type I18n = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey) => string;
  /** "Sunday, 13 December 2026" in the app's language. */
  formatDay: (day: Day) => string;
  /** "13 Dec 2026, 6:05 pm" in the app's language. */
  formatTime: (timestamp: string) => string;
  /** "Dec" or "December 2026" in the app's language. */
  formatMonth: (month: Month, length: 'short' | 'long') => string;
};

const I18nContext = createContext<I18n | null>(null);

const isLanguage = (code: string | null | undefined): code is Language =>
  code !== null && code !== undefined && code in messages;

function firstLanguage(): Language {
  const saved = getSetting('language');
  if (isLanguage(saved)) return saved;
  const phone = getLocales()[0]?.languageCode;
  return isLanguage(phone) ? phone : 'en';
}

type Formatters = Record<'day' | 'time' | 'short' | 'long', Intl.DateTimeFormat>;

// Making a formatter is slow on cheap phones, so each language's set is made once.
const formatters = new Map<Language, Formatters>();

function formattersFor(language: Language): Formatters {
  let made = formatters.get(language);
  if (!made) {
    const locale = `${language}-IN`;
    made = {
      day: new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
      time: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
      short: new Intl.DateTimeFormat(locale, { month: 'short' }),
      long: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }),
    };
    formatters.set(language, made);
  }
  return made;
}

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: Language }) {
  const workerId = useSession((state) => state.session?.workerId);
  const [language, changeLanguage] = useState<Language>(() => initial ?? firstLanguage());
  useEffect(() => {
    if (initial) return;
    const stored = workerId ? localStorage.getItem(`kanakku.language.worker.${workerId}`) : null;
    const next = isLanguage(stored) ? stored : firstLanguage();
    queueMicrotask(() => {
      if (useSession.getState().session?.workerId === workerId) changeLanguage(next);
    });
  }, [workerId, initial]);
  const setLanguage = (next: Language) => {
    changeLanguage(next);
    if (workerId) localStorage.setItem(`kanakku.language.worker.${workerId}`, next);
    else saveSetting('language', next);
  };
  const t = useCallback((key: MessageKey) => messages[language][key], [language]);
  const formatDay = (day: Day) => formattersFor(language).day.format(fromDay(day));
  const formatTime = (timestamp: string) =>
    formattersFor(language).time.format(new Date(timestamp));
  const formatMonth = (month: Month, length: 'short' | 'long') =>
    formattersFor(language)[length].format(fromDay(`${month}-01`));
  return (
    <I18nContext value={{ language, setLanguage, t, formatDay, formatTime, formatMonth }}>
      {children}
    </I18nContext>
  );
}

export function useI18n(): I18n {
  const value = use(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}

export * from './messages';
