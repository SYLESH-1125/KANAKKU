import { previewCsv } from './csv-preview';

test('previews a bounded number of rows and preserves quoted commas', () => {
  const input = '\uFEFFdate,description,amount,direction\r\n2026-12-01,"Milk, morning",40,IN\r\n2026-12-02,Milk,50,IN';
  const preview = previewCsv(input, 1);
  expect(preview.problem).toBeNull();
  expect(preview.totalRows).toBe(2);
  expect(preview.rows).toEqual([['2026-12-01', 'Milk, morning', '40', 'IN']]);
});

test('requires amount and description columns accepted by the server', () => {
  expect(previewCsv('date,description,amount\n2026-12-01,Receipt,100').problem).toBeNull();
  expect(previewCsv('date,description\n2026-12-01,Receipt').problem).toBe('CSV_HEADERS');
});

test('reports empty and unclosed quoted CSV without offering import', () => {
  expect(previewCsv('\ufeff\r\n').problem).toBe('CSV_EMPTY');
  expect(previewCsv('description,amount\n"missing close,100').problem).toBe('CSV_UNCLOSED_QUOTE');
});
