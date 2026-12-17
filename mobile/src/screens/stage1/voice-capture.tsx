import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { interpretCaptureText, transcribeVoice, type InterpretationCandidate, type InterpretTextResponse } from '@/api/stage1';
import { Button } from '@/components/button';
import { Field } from '@/components/field';
import { ThemedText } from '@/components/themed-text';
import type { Language } from '@/i18n';
import { makeStyles, spacing } from '@/theme';

type Props = {
  token: string;
  language: Language;
  incomeStreamId: string;
  onUseDraft: (transcript: string, interpretation: InterpretTextResponse) => void;
};

const copy = {
  en: { title: 'Voice capture', record: 'Start recording', stop: 'Stop and transcribe', cancel: 'Discard recording', play: 'Play recording', pause: 'Pause playback', transcribe: 'Interpret transcript', use: 'Review this work draft', working: 'Processing on your configured local services…', review: 'AI extraction is a draft. Check every field before saving.', transcript: 'Editable transcript', manual: 'If recording or AI fails, enter the work below manually.', error: 'Voice capture failed. Keep the transcript and continue with manual entry.' },
  ta: { title: 'குரல் பதிவு', record: 'பதிவைத் தொடங்கு', stop: 'நிறுத்தி உரையாக மாற்று', cancel: 'பதிவை நீக்கு', play: 'பதிவை இயக்கு', pause: 'இயக்கத்தை நிறுத்து', transcribe: 'உரையைப் புரிந்துகொள்', use: 'இந்த வேலை வரைவைப் பயன்படுத்து', working: 'உள்ளமைக்கப்பட்ட சேவைகள் மூலம் செயலாக்குகிறது…', review: 'AI எடுத்த தகவல்கள் வரைவு மட்டுமே. சேமிப்பதற்கு முன் சரிபார்க்கவும்.', transcript: 'திருத்தக்கூடிய உரை', manual: 'பதிவு அல்லது AI இயங்கவில்லை என்றால் கீழே கைமுறையாகப் பதிவு செய்யலாம்.', error: 'குரல் பதிவு தோல்வியடைந்தது. உரையை வைத்துக்கொண்டு கைமுறையாகத் தொடரவும்.' },
  hi: { title: 'आवाज़ से दर्ज करें', record: 'रिकॉर्डिंग शुरू करें', stop: 'रोकें और लिखित रूप में बदलें', cancel: 'रिकॉर्डिंग हटाएँ', play: 'रिकॉर्डिंग सुनें', pause: 'प्लेबैक रोकें', transcribe: 'लिखित जानकारी समझें', use: 'इस कार्य के मसौदे की समीक्षा करें', working: 'स्थानीय सेवाओं से प्रक्रिया जारी है…', review: 'AI से निकली जानकारी केवल मसौदा है। सेव करने से पहले जाँचें।', transcript: 'संपादन योग्य पाठ', manual: 'रिकॉर्डिंग या AI विफल हो तो नीचे हाथ से दर्ज करें।', error: 'आवाज़ प्रक्रिया विफल हुई। पाठ रखें और हाथ से जारी रखें।' },
} satisfies Record<Language, Record<string, string>>;

export function VoiceCapture({ token, language, incomeStreamId, onUseDraft }: Props) {
  const styles = useStyles();
  const words = copy[language];
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [uri, setUri] = useState<string | null>(null);
  const [transcript, setTranscript] = useState('');
  const [candidate, setCandidate] = useState<InterpretationCandidate | null>(null);
  const [interpretation, setInterpretation] = useState<InterpretTextResponse | null>(null);
  const [provider, setProvider] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const [validationIssues, setValidationIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const player = useAudioPlayer(uri);
  const playerStatus = useAudioPlayerStatus(player);

  useEffect(() => () => {
    void recorder.stop().catch(() => {});
    void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
  }, [recorder]);

  const start = async () => {
    setError('');
    setTranscript('');
    setCandidate(null);
    setInterpretation(null);
    setModelUsed('');
    setValidationIssues([]);
    setUri(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError('MICROPHONE_PERMISSION_DENIED');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      setError(words.error);
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  };

  const stop = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const recordingUri = recorder.uri;
      if (!recordingUri) throw new Error('RECORDING_FILE_MISSING');
      setUri(recordingUri);
      const result = await transcribeVoice(token, recordingUri);
      setTranscript(result.transcript);
      const interpreted = await interpretCaptureText(token, result.transcript, language, incomeStreamId);
      setInterpretation(interpreted);
      setCandidate(interpreted.candidate);
      setProvider(interpreted.provider);
      setModelUsed(interpreted.modelUsed ?? '');
      setValidationIssues(interpreted.validationIssues);
    } catch {
      setError(words.error);
    } finally {
      setBusy(false);
    }
  }, [recorder, token, language, incomeStreamId, words]);

  useEffect(() => {
    if (recorderState.isRecording && recorderState.durationMillis >= 120_000 && !busy) {
      const timeout = setTimeout(() => { void stop(); }, 0);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [recorderState.isRecording, recorderState.durationMillis, busy, stop]);

  const interpret = async () => {
    if (!transcript.trim() || !incomeStreamId) return;
    setBusy(true);
    setError('');
    try {
      const interpreted = await interpretCaptureText(token, transcript.trim(), language, incomeStreamId);
      setInterpretation(interpreted);
      setCandidate(interpreted.candidate);
      setProvider(interpreted.provider);
      setModelUsed(interpreted.modelUsed ?? '');
      setValidationIssues(interpreted.validationIssues);
    } catch {
      setError(words.error);
    } finally {
      setBusy(false);
    }
  };

  const useDraft = () => {
    if (!candidate || !interpretation) return;
    onUseDraft(transcript, interpretation);
  };

  const discard = async () => {
    if (recorderState.isRecording) await recorder.stop().catch(() => {});
    if (uri) new File(uri).delete();
    setUri(null);
    setTranscript('');
    setCandidate(null);
    setInterpretation(null);
    setError('');
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
  };

  const duration = Math.floor(recorderState.durationMillis / 1000);
  return (
    <View style={styles.panel}>
      <ThemedText variant="heading">{words.title}</ThemedText>
      <ThemedText variant="small">{words.manual}</ThemedText>
      {recorderState.isRecording ? (
        <>
          <ThemedText role="status">● REC · {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')} · max 2 minutes</ThemedText>
          <Button title={words.stop} onPress={stop} loading={busy} />
          <Button variant="quiet" title={words.cancel} onPress={discard} disabled={busy} />
        </>
      ) : (
        <Button title={words.record} onPress={start} disabled={busy} />
      )}
      {busy ? <ThemedText role="status">{words.working}</ThemedText> : null}
      {uri && !recorderState.isRecording ? (
        <Button variant="quiet" title={playerStatus.playing ? words.pause : words.play} onPress={() => playerStatus.playing ? player.pause() : player.play()} />
      ) : null}
      {uri ? (
        <>
          <Field label={words.transcript} value={transcript} onChangeText={setTranscript} multiline numberOfLines={4} maxLength={12000} />
          <Button variant="secondary" title={words.transcribe} onPress={interpret} loading={busy} disabled={!incomeStreamId} />
          <Button variant="quiet" title={words.cancel} onPress={discard} disabled={busy} />
        </>
      ) : null}
      {candidate ? (
        <View style={styles.review}>
          <ThemedText variant="bodyStrong">{words.review}</ThemedText>
          <ThemedText>Intent: {candidate.intent} · Interpreter: {provider}{modelUsed ? ` · ${modelUsed}` : ''}</ThemedText>
          {candidate.customerName ? <ThemedText>Customer: {candidate.customerName}</ThemedText> : null}
          {candidate.workDescription ? <ThemedText>Service: {candidate.workDescription}</ThemedText> : null}
          {candidate.agreedAmountPaise !== null ? <ThemedText>Total: ₹{(candidate.agreedAmountPaise / 100).toFixed(2)}</ThemedText> : null}
          {candidate.payments.map((payment, index) => <ThemedText key={`${index}-${payment.paymentMethod}`}>Reported {payment.paymentMethod}: ₹{(payment.amountPaise / 100).toFixed(2)} · {payment.status}</ThemedText>)}
          {candidate.unresolvedFields.length ? <ThemedText>Needs review: {candidate.unresolvedFields.join(', ')}</ThemedText> : null}
          {candidate.conflictingFields.length ? <ThemedText role="alert">Conflicting details: {candidate.conflictingFields.join(', ')}</ThemedText> : null}
          {validationIssues.map((item) => <ThemedText key={item} role="alert">Safety check: {item}</ThemedText>)}
          {candidate.clarificationCandidates.map((item) => <ThemedText key={item}>{item}</ThemedText>)}
          <Button title={words.use} onPress={useDraft} disabled={busy || !interpretation} />
        </View>
      ) : null}
      {error ? <ThemedText role="alert">{error}</ThemedText> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  panel: { gap: spacing.sm, padding: spacing.md, borderRadius: 16, backgroundColor: colors.paper },
  review: { gap: spacing.xs, paddingTop: spacing.sm },
}));
