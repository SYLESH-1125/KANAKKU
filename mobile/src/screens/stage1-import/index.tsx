import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { View } from 'react-native';

import { importCsvHistory, type CsvImportResult } from '@/api/stage1';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { previewCsv, type CsvPreview } from '@/utils/csv-preview';
import { makeStyles, spacing } from '@/theme';

type Selection = {
  uri: string;
  name: string;
  mimeType: string | null;
  requestId: string;
  preview: CsvPreview;
};

export function Stage1CsvImport() {
  const styles = useStyles();
  const token = useSession((state) => state.session)?.token;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  async function chooseCsv() {
    setProblem('');
    setResult(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const file = picked.assets[0];
      if (!file.name.toLocaleLowerCase().endsWith('.csv')) {
        setSelection(null);
        setProblem('Choose a file whose name ends in .csv.');
        return;
      }
      if (file.size !== undefined && file.size > 2_000_000) {
        setSelection(null);
        setProblem('CSV files must be 2 MB or smaller.');
        return;
      }
      const text = await new File(file.uri).text();
      const preview = previewCsv(text);
      setSelection({
        uri: file.uri,
        name: file.name,
        mimeType: file.mimeType ?? null,
        requestId: Crypto.randomUUID(),
        preview,
      });
      if (preview.problem) setProblem(preview.problem === 'CSV_HEADERS'
        ? 'CSV needs amount and description columns. The server accepts date, direction and reference as optional columns.'
        : preview.problem === 'CSV_UNCLOSED_QUOTE'
          ? 'A quoted field is not closed. Fix the CSV and choose it again.'
          : 'The CSV has no rows to import.');
    } catch {
      setSelection(null);
      setProblem('Could not read that file. Choose a UTF-8 CSV and try again.');
    }
  }

  async function importRows() {
    if (!token || !selection || selection.preview.problem || busy) return;
    setBusy(true);
    setProblem('');
    try {
      setResult(await importCsvHistory(
        token,
        selection.requestId,
        selection.uri,
        selection.name,
        selection.mimeType,
      ));
    } catch {
      setProblem('Import was not confirmed. Keep this screen open and retry; the same request ID prevents duplicate batches.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <StackScreen>
      <View style={styles.content}>
        <ThemedText variant="title" role="heading">Import past financial records</ThemedText>
        <ThemedText>Choose a UTF-8 CSV with amount and description columns. Preview the first rows before sending.</ThemedText>
        <ThemedText variant="small">Imported rows remain source observations for review. Bank credits are not automatically counted as income.</ThemedText>
        {!token ? <ThemedText>Sign in to import a file.</ThemedText> : null}
        <Button title="Choose CSV file" variant="secondary" onPress={() => void chooseCsv()} disabled={!token || busy} />
        {selection ? (
          <Card>
            <ThemedText variant="bodyStrong">{selection.name}</ThemedText>
            <ThemedText>{`${selection.preview.totalRows} data rows · ${selection.preview.headers.join(' · ')}`}</ThemedText>
            {selection.preview.rows.map((row, index) => (
              <ThemedText key={`${index}-${row.join('|')}`} variant="small" selectable>
                {row.join('  |  ')}
              </ThemedText>
            ))}
          </Card>
        ) : null}
        {problem ? <ThemedText role="alert">{problem}</ThemedText> : null}
        {selection && !selection.preview.problem ? (
          <Button
            title={`Import ${selection.preview.totalRows} rows for review`}
            onPress={() => void importRows()}
            loading={busy}
            disabled={!token || selection.preview.totalRows === 0}
          />
        ) : null}
        {result ? (
          <Card tone="plain">
            <ThemedText variant="bodyStrong">Import saved for review</ThemedText>
            <ThemedText>{`${result.rowCount} source rows · ${result.status}`}</ThemedText>
            <ThemedText variant="small" selectable>Batch: {result.importBatchId}</ThemedText>
            <ThemedText>These records are not yet classified as income.</ThemedText>
          </Card>
        ) : null}
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles(() => ({ content: { gap: spacing.md } }));
