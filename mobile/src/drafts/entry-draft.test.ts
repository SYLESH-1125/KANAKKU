import {
  changeDraft,
  draftDetails,
  draftProblems,
  dropDraft,
  isStarted,
  newDraft,
  useDrafts,
} from './entry-draft';

jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));

const ready = { ...newDraft('IN'), amount: '500', description: ' Blouse ' };

test('what is typed is kept on the phone and can be continued after a restart', async () => {
  changeDraft('IN', { description: 'Blouse', step: 'customer' });
  const { id } = useDrafts.getState().IN!;
  await useDrafts.persist.rehydrate();
  expect(useDrafts.getState().IN).toMatchObject({ id, description: 'Blouse', step: 'customer' });
  expect(useDrafts.getState().OUT).toBeNull();
});

test('income and expense drafts do not touch each other', () => {
  changeDraft('OUT', { description: 'Thread' });
  dropDraft('IN');
  expect(useDrafts.getState()).toMatchObject({ IN: null, OUT: { description: 'Thread' } });
});

test('a damaged draft is dropped and the other one is kept', async () => {
  changeDraft('OUT', { description: 'Thread' });
  const saved = JSON.parse(localStorage.getItem('kanakku.drafts')!);
  saved.state.IN = { id: 5 };
  localStorage.setItem('kanakku.drafts', JSON.stringify(saved));
  await useDrafts.persist.rehydrate();
  expect(useDrafts.getState()).toMatchObject({ IN: null, OUT: { description: 'Thread' } });
});

test('only tapping a choice is not an unfinished entry', () => {
  expect(isStarted({ ...newDraft('IN'), paymentMethod: 'UPI' })).toBe(false);
  expect(isStarted({ ...newDraft('IN'), amount: '5' })).toBe(true);
  expect(isStarted(null)).toBe(false);
});

test('a finished draft becomes tidy record details', () => {
  expect(draftDetails({ ...ready, repeatCustomer: 'YES', part: 'PART' })).toMatchObject({
    amountPaise: 50000,
    description: 'Blouse',
    customerName: null,
    repeatCustomer: true,
    partPayment: true,
    notes: null,
  });
});

test('work details are left out when the money turns out to be a loan', () => {
  expect(
    draftDetails({
      ...ready,
      category: 'LOAN_RECEIVED',
      workType: 'TAILOR',
      completedOn: '2026-12-12',
      repeatCustomer: 'NO',
    })
  ).toMatchObject({ workType: null, completedOn: null, repeatCustomer: null });
});

test('everything wrong is named, and nothing can be saved until it is fixed', () => {
  const wrong = {
    ...newDraft('IN'),
    amount: 'abc',
    customerPhone: '123',
    orderedOn: '2026-12-12',
    completedOn: '2026-12-10',
  };
  expect(draftProblems(wrong)).toEqual([
    'descriptionError',
    'dateOrderError',
    'phoneError',
    'amountError',
  ]);
  expect(draftDetails(wrong)).toBeNull();
});
