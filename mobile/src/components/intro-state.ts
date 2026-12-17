import { create } from 'zustand';

/** Each new number plays the opening logo again: when the app opens and after every login. */
export const useIntro = create(() => ({ plays: 1 }));

export const playIntro = () => useIntro.setState(({ plays }) => ({ plays: plays + 1 }));
