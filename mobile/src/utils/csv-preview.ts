export type CsvPreview = {
  headers: string[];
  rows: string[][];
  totalRows: number;
  problem: 'CSV_EMPTY' | 'CSV_UNCLOSED_QUOTE' | 'CSV_HEADERS' | null;
};

const requiredGroups = [
  ['amount', 'amount_inr', 'value'],
  ['description', 'details', 'narration', 'particulars'],
];

/** Parse CSV quoting for a bounded import preview. The server remains authoritative. */
export function previewCsv(text: string, visibleRows = 5): CsvPreview {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      row.push(cell);
      if (row.some((value) => value.trim())) records.push(row);
      row = [];
      cell = '';
      if (char === '\r' && source[index + 1] === '\n') index += 1;
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim())) records.push(row);
  if (quoted) return { headers: [], rows: [], totalRows: 0, problem: 'CSV_UNCLOSED_QUOTE' };
  if (records.length === 0) return { headers: [], rows: [], totalRows: 0, problem: 'CSV_EMPTY' };

  const headers = records[0].map((value) => value.trim());
  const normalized = headers.map((value) => value.toLocaleLowerCase());
  if (requiredGroups.some((group) => !normalized.some((header) => group.includes(header)))) {
    return { headers, rows: [], totalRows: records.length - 1, problem: 'CSV_HEADERS' };
  }
  return {
    headers,
    rows: records.slice(1, visibleRows + 1),
    totalRows: records.length - 1,
    problem: null,
  };
}
