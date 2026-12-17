import * as SecureStore from 'expo-secure-store';

const KEY = 'kanakku.session';

/** Kept in the phone's protected storage, never beside the ordinary settings. */
export const readStored = () => SecureStore.getItemAsync(KEY);
export const writeStored = (value: string) => SecureStore.setItemAsync(KEY, value);
export const clearStored = () => SecureStore.deleteItemAsync(KEY);
