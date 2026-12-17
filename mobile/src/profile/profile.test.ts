import { emptyProfile, profileProgress, updateProfile, useProfile } from './profile';

test('a new worker starts at zero and is asked for their details first', () => {
  expect(profileProgress(emptyProfile)).toEqual({ percent: 0, next: 'details' });
});

test('setup resumes at the first part that is missing, even if later parts are done', () => {
  const profile = { ...emptyProfile, name: 'Meena', state: 'Tamil Nadu', incomeSources: ['CASH' as const] };
  expect(profileProgress(profile)).toEqual({ percent: 40, next: 'occupation' });
});

test('answers are kept on the phone as they are given', () => {
  updateProfile({ name: 'Meena' });
  expect(JSON.parse(localStorage.getItem('kanakku.profile')!).state.name).toBe('Meena');
});

test('damaged saved answers do not stop the app from opening', async () => {
  localStorage.setItem('kanakku.profile', '{"state":{"name":5,"occupations":"x"},"version":0}');
  await useProfile.persist.rehydrate();
  expect(typeof useProfile.getState().name).toBe('string');
});
