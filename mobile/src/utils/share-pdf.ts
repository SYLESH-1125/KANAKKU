import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/** Opens the phone's share sheet with a PDF, or the print window in the browser preview. */
export async function sharePdf(html: string, title: string): Promise<void> {
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: title,
  });
}

/** Share the actual PDF returned by the authenticated report endpoint. */
function validatePdf(bytes: Uint8Array<ArrayBuffer>): void {
  if (bytes.length < 8 || String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') {
    throw new Error('INVALID_PDF');
  }
}

async function writePdf(bytes: Uint8Array<ArrayBuffer>, filename: string, permanent: boolean): Promise<File> {
  const file = new File(permanent ? Paths.document : Paths.cache, `${Date.now()}-${filename}`);
  file.create();
  await file.write(bytes);
  if (!file.exists || file.size !== bytes.length) throw new Error('PDF_WRITE_INCOMPLETE');
  const saved = await file.bytes();
  validatePdf(saved);
  return file;
}

export async function sharePdfBytes(bytes: Uint8Array<ArrayBuffer>, title: string, filename = 'kanakku-report.pdf'): Promise<void> {
  validatePdf(bytes);
  if (Platform.OS === 'web') {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const file = new globalThis.File([blob], filename, { type: 'application/pdf' });
    if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return;
    }
    const url = URL.createObjectURL(blob);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) { URL.revokeObjectURL(url); throw new Error('PDF_PREVIEW_BLOCKED'); }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const file = await writePdf(bytes, filename, false);
  if (!(await Sharing.isAvailableAsync())) throw new Error('SHARING_UNAVAILABLE');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}

/** Browser download, or phone's Files/Save target with a persistent local PDF. */
export async function savePdfBytes(bytes: Uint8Array<ArrayBuffer>, title: string, filename = 'kanakku-report.pdf'): Promise<void> {
  validatePdf(bytes);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const file = await writePdf(bytes, filename, true);
  if (!(await Sharing.isAvailableAsync())) throw new Error('FILES_PICKER_UNAVAILABLE');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `Save ${title} to Files` });
}

export function pdfFailureMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  if (code === 'INVALID_PDF') return 'The server did not return a readable PDF. Please retry.';
  if (code === 'PDF_WRITE_INCOMPLETE') return 'The PDF could not be saved completely on this phone. Free some storage and retry.';
  if (code === 'SHARING_UNAVAILABLE' || code === 'FILES_PICKER_UNAVAILABLE') return 'No app can open the PDF sharing sheet. Install or enable a Files app and retry.';
  if (code === 'PDF_PREVIEW_BLOCKED') return 'Your browser blocked the PDF preview. Allow pop-ups for KANAKKU and retry.';
  if (code === 'BACKEND_UNREACHABLE' || code === 'NETWORK_TIMEOUT') return 'Could not reach KANAKKU to generate the PDF. Check your connection and retry.';
  return 'Could not open the PDF. Please retry, or use Save PDF.';
}
