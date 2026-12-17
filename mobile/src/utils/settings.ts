import 'expo-sqlite/localStorage/install';

/** Small choices kept on this phone. Nothing secret belongs here. */
type Setting = 'language' | 'workerName' | 'entryStyle';

export const getSetting = (name: Setting) => localStorage.getItem(`kanakku.${name}`);
export const saveSetting = (name: Setting, value: string) =>
  localStorage.setItem(`kanakku.${name}`, value);
