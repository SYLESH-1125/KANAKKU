import 'expo-sqlite/localStorage/install';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { interpretCaptureText, transcribeVoice, type InterpretationCandidate, type InterpretTextResponse, type SpeakingLanguage } from '@/api/stage1';
import { ApiError } from '@/api/client';
import { Button } from '@/components/button';
import { Chips } from '@/components/chips';
import { Field } from '@/components/field';
import { ThemedText } from '@/components/themed-text';
import type { Language } from '@/i18n';
import { useSession } from '@/account/session';
import { makeStyles, spacing } from '@/theme';

type Props = {
  token: string;
  language: Language;
  incomeStreamId: string;
  onUseDraft: (transcript: string, interpretation: InterpretTextResponse) => void;
};

const copy = {
  en: { title: 'Tell us about your work', record: 'Start recording', stop: 'Stop and transcribe', cancel: 'Discard recording', stopProcessing: 'Stop processing and edit', play: 'Play recording', pause: 'Pause playback', retry: 'Try this recording again', transcribe: 'Review these words', use: 'Use this draft', preparing: 'Preparing your recording…', transcribing: 'Transcribing your words…', interpreting: 'Understanding your entry…', review: 'Check every amount and payment before saving.', transcript: 'Your words (you can edit them)', manual: 'You can type your words here if recording is unavailable.', error: 'We could not process the recording. Try this recording again or enter your words.', timeout: 'This is taking too long. Your recording and words are still here. Edit the words and try again.', permission: 'Microphone access was not given. Type your words or enter the work manually.' },
  ta: { title: 'உங்கள் வேலையைச் சொல்லுங்கள்', record: 'பதிவைத் தொடங்கு', stop: 'நிறுத்தி உரையாக மாற்று', cancel: 'பதிவை நீக்கு', stopProcessing: 'நிறுத்தி உரையைத் திருத்து', play: 'பதிவை இயக்கு', pause: 'இயக்கத்தை நிறுத்து', retry: 'இதே பதிவை மீண்டும் முயற்சி செய்', transcribe: 'இந்த உரையைச் சரிபார்க்கவும்', use: 'இந்த வரைவைப் பயன்படுத்து', preparing: 'பதிவைத் தயாரிக்கிறது…', transcribing: 'உங்கள் பேச்சை எழுத்தாக்குகிறது…', interpreting: 'பதிவைப் புரிந்துகொள்கிறது…', review: 'சேமிப்பதற்கு முன் தொகைகளையும் பணப் பதிவுகளையும் சரிபார்க்கவும்.', transcript: 'உங்கள் சொற்கள் (திருத்தலாம்)', manual: 'பதிவு செய்ய முடியாவிட்டால் இங்கே எழுதலாம்.', error: 'பதிவைச் செயலாக்க முடியவில்லை. இதே பதிவை மீண்டும் முயற்சி செய்யவும் அல்லது எழுதவும்.', timeout: 'இதற்கு அதிக நேரமாகிறது. பதிவு இங்கே உள்ளது. சொற்களைத் திருத்தி மீண்டும் முயலவும்.', permission: 'மைக்ரோஃபோன் அனுமதி இல்லை. இங்கே எழுதவும் அல்லது கைமுறையாகப் பதிவு செய்யவும்.' },
  hi: { title: 'अपने काम के बारे में बताएं', record: 'रिकॉर्डिंग शुरू करें', stop: 'रोकें और लिखित रूप में बदलें', cancel: 'रिकॉर्डिंग हटाएँ', stopProcessing: 'रोकें और शब्द सुधारें', play: 'रिकॉर्डिंग सुनें', pause: 'प्लेबैक रोकें', retry: 'इसी रिकॉर्डिंग को फिर आज़माएँ', transcribe: 'इन शब्दों की जाँच करें', use: 'इस मसौदे का उपयोग करें', preparing: 'रिकॉर्डिंग तैयार हो रही है…', transcribing: 'आपकी आवाज़ लिखी जा रही है…', interpreting: 'आपकी बात समझी जा रही है…', review: 'सहेजने से पहले सभी राशियाँ जाँचें।', transcript: 'आपके शब्द (संपादित करें)', manual: 'रिकॉर्डिंग उपलब्ध न हो तो यहाँ लिखें।', error: 'रिकॉर्डिंग नहीं पढ़ सके। इसे फिर आज़माएँ या अपने शब्द लिखें।', timeout: 'इसमें बहुत समय लग रहा है। रिकॉर्डिंग और शब्द यहीं हैं। शब्द सुधारकर फिर कोशिश करें।', permission: 'माइक्रोफ़ोन की अनुमति नहीं है। यहाँ लिखें या हाथ से दर्ज करें।' },
} satisfies Record<Language, Record<string, string>>;

const stages = {
  en: ['Recording captured', 'Preparing and sending audio', 'Listening to your recording', 'Understanding your entry', 'Checking payment details', 'Ready to review'],
  ta: ['பதிவு செய்யப்பட்டது', 'ஒலியை அனுப்புகிறது', 'பதிவைக் கேட்கிறது', 'உங்கள் பதிவைப் புரிந்துகொள்கிறது', 'பண விவரங்களைச் சரிபார்க்கிறது', 'சரிபார்க்கத் தயார்'],
  hi: ['रिकॉर्डिंग तैयार है', 'ऑडियो भेजा जा रहा है', 'रिकॉर्डिंग सुनी जा रही है', 'आपकी बात समझी जा रही है', 'भुगतान जाँचा जा रहा है', 'समीक्षा के लिए तैयार'],
} satisfies Record<Language, string[]>;

const reviewLabels = {
  en: { customer: 'Customer', activity: 'Activity', work: 'Work value', received: 'Received', due: 'Still due', payment: 'Payment' },
  ta: { customer: 'வாடிக்கையாளர்', activity: 'வேலை', work: 'வேலைத் தொகை', received: 'பெற்றது', due: 'இன்னும் வரவேண்டியது', payment: 'பணம்' },
  hi: { customer: 'ग्राहक', activity: 'काम', work: 'काम की राशि', received: 'मिला', due: 'अभी बाकी', payment: 'भुगतान' },
} satisfies Record<Language, Record<string, string>>;

function voiceLog(id: string, stage: string, started?: number) {
  if (__DEV__) console.info(`[VOICE][${id}] ${stage}${started === undefined ? '' : ` duration_ms=${Math.round(performance.now() - started)}`}`);
}

function voiceError(id: string, stage: string, error: unknown) {
  if (!__DEV__) return;
  console.info(`[VOICE][${id}] ${stage} code=${error instanceof ApiError ? error.code : error instanceof Error ? error.message : 'UNKNOWN'} status=${error instanceof ApiError ? error.status : 0}`);
}

export function VoiceCapture({ token, language, incomeStreamId, onUseDraft }: Props) {
  const styles = useStyles();
  const words = copy[language];
  const labels = reviewLabels[language];
  const workerId = useSession((state) => state.session?.workerId);
  const [speakingLanguage, setSpeakingLanguage] = useState<SpeakingLanguage>(() => {
    const stored = workerId ? localStorage.getItem(`kanakku.speaking.worker.${workerId}`) : null;
    return stored === 'en' || stored === 'ta' || stored === 'mixed' || stored === 'hi' ? stored : language;
  });
  const [languageWarning, setLanguageWarning] = useState(false);
  const [showProcessingDetails, setShowProcessingDetails] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [uri, setUri] = useState<string | null>(null);
  const [transcript, setTranscript] = useState('');
  const [candidate, setCandidate] = useState<InterpretationCandidate | null>(null);
  const [interpretation, setInterpretation] = useState<InterpretTextResponse | null>(null);
  const [validationIssues, setValidationIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [processing, setProcessing] = useState<'preparing' | 'transcribing' | 'interpreting' | null>(null);
  const [error, setError] = useState('');
  const [captured, setCaptured] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);
  const requestId = useRef(0);
  const stopping = useRef(false);
  const reviewedText = useRef('');
  const activeRequest = useRef<AbortController | null>(null);
  const audioUriRef = useRef<string | null>(null);
  const player = useAudioPlayer(uri);
  const playerStatus = useAudioPlayerStatus(player);

  useEffect(() => {
    if (!busy) return;
    const tick = () => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [busy]);

  useEffect(() => () => {
    requestId.current += 1;
    activeRequest.current?.abort();
    void recorder.stop().catch(() => {});
    void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    if (audioUriRef.current && Platform.OS !== 'web') {
      try { new File(audioUriRef.current).delete(); } catch { /* Temporary file may already be gone. */ }
    }
  }, [recorder]);

  const chooseSpeakingLanguage = (next: SpeakingLanguage) => {
    if (next === speakingLanguage) return;
    requestId.current += 1;
    activeRequest.current?.abort();
    activeRequest.current = null;
    setBusy(false);
    setProcessing(null);
    setSpeakingLanguage(next);
    if (workerId) localStorage.setItem(`kanakku.speaking.worker.${workerId}`, next);
    setCandidate(null);
    setInterpretation(null);
    setValidationIssues([]);
    if (uri) setLanguageWarning(true);
  };

  const start = async () => {
    requestId.current += 1;
    activeRequest.current?.abort();
    setError('');
    setCandidate(null);
    setInterpretation(null);
    setValidationIssues([]);
    if (audioUriRef.current && Platform.OS !== 'web') {
      try { new File(audioUriRef.current).delete(); } catch { /* Temporary file may already be gone. */ }
    }
    audioUriRef.current = null;
    setUri(null);
    setCaptured(false);
    setLanguageWarning(false);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError(words.permission);
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      setTranscript('');
      recorder.record();
    } catch {
      setError(words.error);
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  };

  const stop = useCallback(async () => {
    if (stopping.current) return;
    stopping.current = true;
    const id = ++requestId.current;
    const controller = new AbortController();
    activeRequest.current?.abort();
    activeRequest.current = controller;
    const voiceRequestId = Crypto.randomUUID();
    const totalStarted = performance.now();
    setBusy(true);
    setProcessing('preparing');
    startedAt.current = Date.now();
    setElapsed(0);
    setError('');
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      voiceLog(voiceRequestId, 'recording_finalized', totalStarted);
      const recordingUri = recorder.uri;
      if (!recordingUri) throw new Error('RECORDING_FILE_MISSING');
      if (Platform.OS !== 'web' && new File(recordingUri).size === 0) throw new Error('EMPTY_RECORDING');
      if (id !== requestId.current) { voiceLog(voiceRequestId, 'late_transcription_ignored'); return; }
      setCaptured(true);
      setUri(recordingUri);
      audioUriRef.current = recordingUri;
      setProcessing('transcribing');
      const transcriptionStarted = performance.now();
      voiceLog(voiceRequestId, 'transcription_started');
      const result = await transcribeVoice(token, recordingUri, speakingLanguage, language, controller.signal, voiceRequestId);
      if (id !== requestId.current) { voiceLog(voiceRequestId, 'late_interpretation_ignored'); return; }
      voiceLog(voiceRequestId, 'transcription_completed', transcriptionStarted);
      setTranscript(result.transcript);
      setLanguageWarning(result.languageReviewRequired);
      if (result.languageReviewRequired) { voiceLog(voiceRequestId, 'language_review_required'); return; }
      setProcessing('interpreting');
      const interpretationStarted = performance.now();
      voiceLog(voiceRequestId, 'interpretation_started');
      const interpreted = await interpretCaptureText(token, result.transcript, language, incomeStreamId, controller.signal, voiceRequestId);
      if (id !== requestId.current) return;
      voiceLog(voiceRequestId, `interpretation_completed provider=${interpreted.provider} model=${interpreted.modelUsed ?? 'none'}`, interpretationStarted);
      reviewedText.current = result.transcript;
      setInterpretation(interpreted);
      setCandidate(interpreted.candidate);
      setValidationIssues(interpreted.validationIssues);
      voiceLog(voiceRequestId, `draft_state_applied state=${interpreted.safeForWorkCapture ? 'READY_FOR_REVIEW' : 'NEEDS_CLARIFICATION'}`);
      voiceLog(voiceRequestId, 'draft_ready', totalStarted);
    } catch (error) {
      if (id === requestId.current) { voiceError(voiceRequestId, 'processing_failed', error); setError(error instanceof ApiError && error.code === 'NETWORK_TIMEOUT' ? words.timeout : words.error); }
    } finally {
      stopping.current = false;
      if (activeRequest.current === controller) { setBusy(false); setProcessing(null); activeRequest.current = null; }
    }
  }, [recorder, token, language, speakingLanguage, incomeStreamId, words]);

  const retryAudio = async () => {
    if (!uri || busy) return;
    const id = ++requestId.current;
    const controller = new AbortController();
    activeRequest.current?.abort();
    activeRequest.current = controller;
    const voiceRequestId = Crypto.randomUUID();
    const totalStarted = performance.now();
    startedAt.current = Date.now();
    setElapsed(0);
    setBusy(true);
    setError('');
    setLanguageWarning(false);
    setCandidate(null);
    setInterpretation(null);
    setValidationIssues([]);
    setProcessing('transcribing');
    try {
      voiceLog(voiceRequestId, 'transcription_retry_started');
      const result = await transcribeVoice(token, uri, speakingLanguage, language, controller.signal, voiceRequestId);
      if (id !== requestId.current) { voiceLog(voiceRequestId, 'late_transcription_ignored'); return; }
      voiceLog(voiceRequestId, 'transcription_completed', totalStarted);
      setTranscript(result.transcript);
      setLanguageWarning(result.languageReviewRequired);
      if (result.languageReviewRequired) { voiceLog(voiceRequestId, 'language_review_required'); return; }
      setProcessing('interpreting');
      const interpretationStarted = performance.now();
      const interpreted = await interpretCaptureText(token, result.transcript, language, incomeStreamId, controller.signal, voiceRequestId);
      if (id !== requestId.current) { voiceLog(voiceRequestId, 'late_interpretation_ignored'); return; }
      voiceLog(voiceRequestId, `interpretation_completed provider=${interpreted.provider} model=${interpreted.modelUsed ?? 'none'}`, interpretationStarted);
      reviewedText.current = result.transcript;
      setInterpretation(interpreted);
      setCandidate(interpreted.candidate);
      setValidationIssues(interpreted.validationIssues);
      voiceLog(voiceRequestId, `draft_state_applied state=${interpreted.safeForWorkCapture ? 'READY_FOR_REVIEW' : 'NEEDS_CLARIFICATION'}`);
      voiceLog(voiceRequestId, 'draft_ready', totalStarted);
    } catch (error) {
      if (id === requestId.current) { voiceError(voiceRequestId, 'retry_failed', error); setError(error instanceof ApiError && error.code === 'NETWORK_TIMEOUT' ? words.timeout : words.error); }
    } finally {
      if (activeRequest.current === controller) { setBusy(false); setProcessing(null); activeRequest.current = null; }
    }
  };

  useEffect(() => {
    if (recorderState.isRecording && recorderState.durationMillis >= 120_000 && !busy) {
      const timeout = setTimeout(() => { void stop(); }, 0);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [recorderState.isRecording, recorderState.durationMillis, busy, stop]);

  const interpret = async () => {
    if (!transcript.trim() || !incomeStreamId || languageWarning) return;
    const id = ++requestId.current;
    const controller = new AbortController();
    activeRequest.current?.abort();
    activeRequest.current = controller;
    setBusy(true);
    setProcessing('interpreting');
    startedAt.current = Date.now();
    setElapsed(0);
    setError('');
    try {
      const interpreted = await interpretCaptureText(token, transcript.trim(), language, incomeStreamId, controller.signal, Crypto.randomUUID());
      if (id !== requestId.current) return;
      reviewedText.current = transcript.trim();
      setInterpretation(interpreted);
      setCandidate(interpreted.candidate);
      setValidationIssues(interpreted.validationIssues);
      voiceLog('manual', `draft_state_applied state=${interpreted.safeForWorkCapture ? 'READY_FOR_REVIEW' : 'NEEDS_CLARIFICATION'}`);
    } catch (error) {
      if (id === requestId.current) { voiceError('manual', 'interpretation_failed', error); setError(error instanceof ApiError && error.code === 'NETWORK_TIMEOUT' ? words.timeout : words.error); }
    } finally {
      if (activeRequest.current === controller) { setBusy(false); setProcessing(null); activeRequest.current = null; }
    }
  };

  const useDraft = () => {
    if (!candidate || !interpretation || languageWarning || transcript.trim() !== reviewedText.current) return;
    onUseDraft(transcript, interpretation);
    if (audioUriRef.current && Platform.OS !== 'web') {
      try { new File(audioUriRef.current).delete(); } catch { /* Temporary file may already be gone. */ }
      audioUriRef.current = null;
    }
  };

  const stopProcessing = () => {
    requestId.current += 1;
    activeRequest.current?.abort();
    activeRequest.current = null;
    setBusy(false);
    setProcessing(null);
    setLanguageWarning(false);
  };

  const discard = async () => {
    requestId.current += 1;
    activeRequest.current?.abort();
    activeRequest.current = null;
    if (recorderState.isRecording) await recorder.stop().catch(() => {});
    if (uri) { try { new File(uri).delete(); } catch { /* Recording may already be removed. */ } }
    setUri(null);
    setCaptured(false);
    setTranscript('');
    setCandidate(null);
    setInterpretation(null);
    setError('');
    setBusy(false);
    setProcessing(null);
    setLanguageWarning(false);
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
  };

  const duration = Math.floor(recorderState.durationMillis / 1000);
  const receivedPaise = candidate?.payments
    .filter((payment) => payment.status === 'REPORTED_RECEIVED' && payment.direction !== 'OUT')
    .reduce((sum, payment) => sum + payment.amountPaise, 0) ?? 0;
  const duePaise = candidate?.agreedAmountPaise === null || candidate?.agreedAmountPaise === undefined
    ? null : Math.max(0, candidate.agreedAmountPaise - receivedPaise);
  const showProgress = captured || busy || Boolean(candidate);
  const compactProgress = !busy && Boolean(transcript) && !error && !showProcessingDetails;
  const stepState = (index: number): 'done' | 'active' | 'waiting' | 'failed' => {
    if (error && showProgress && (index === (transcript ? 3 : captured ? 2 : 1))) return 'failed';
    if (candidate) return 'done';
    if (index === 0) return captured ? 'done' : 'active';
    if (processing === 'preparing') return index === 1 ? 'active' : 'waiting';
    if (processing === 'transcribing') return index === 1 || index === 2 ? 'active' : 'waiting';
    if (transcript) {
      if (index <= 2) return 'done';
      return processing === 'interpreting' && index === 3 ? 'active' : 'waiting';
    }
    return 'waiting';
  };
  return (
    <View style={styles.panel}>
      <ThemedText variant="heading">{words.title}</ThemedText>
      <Chips label={language === 'ta' ? 'பேசும் மொழி' : language === 'hi' ? 'बोलने की भाषा' : 'Speaking language'}
        value={speakingLanguage} onChange={chooseSpeakingLanguage}
        options={[
          { value: 'en', label: 'English' }, { value: 'ta', label: 'தமிழ்' },
          { value: 'mixed', label: 'Tamil + English' },
          ...(language === 'hi' ? [{ value: 'hi' as const, label: 'हिन्दी' }] : []),
        ]} />
      {recorderState.isRecording ? (
        <>
          <ThemedText role="status">● REC · {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')} · max 2 minutes</ThemedText>
          <Button title={words.stop} onPress={stop} loading={busy} />
          <Button variant="quiet" title={words.cancel} onPress={discard} disabled={busy} />
        </>
      ) : !uri ? (
        <Button title={words.record} onPress={start} disabled={busy} />
      ) : null}
      {compactProgress ? <Button variant="quiet" title={languageWarning
        ? (language === 'ta' ? 'சொற்களைச் சரிபார்க்கவும் · படிகளைக் காண்' : language === 'hi' ? 'शब्द जाँचें · चरण देखें' : 'Check the words · View steps')
        : (language === 'ta' ? 'பதிவு தயாராக உள்ளது · படிகளைக் காண்' : language === 'hi' ? 'रिकॉर्डिंग तैयार है · चरण देखें' : 'Recording processed · View steps')} onPress={() => setShowProcessingDetails(true)} /> : null}
      {showProgress && !compactProgress ? <View style={styles.progress} accessibilityLabel={stages[language].map((label, index) => `${label}: ${stepState(index)}`).join(', ')}>
        {stages[language].map((label, index) => {
          const state = stepState(index);
          return <View key={label} style={styles.step}>
            {state === 'active' ? <ActivityIndicator size="small" color={styles.activeDot.color} /> : <ThemedText style={state === 'done' ? styles.doneDot : state === 'failed' ? styles.failedDot : styles.waitingDot}>{state === 'done' ? '✓' : state === 'failed' ? '!' : '○'}</ThemedText>}
            <ThemedText variant="small" style={state === 'waiting' ? styles.waitingLabel : state === 'active' ? styles.activeLabel : undefined}>{label}</ThemedText>
          </View>;
        })}
        {busy ? <ThemedText variant="small" role="status">{elapsed}s · {elapsed >= 10 ? words.manual : words[processing ?? 'preparing']}</ThemedText> : null}
        {!busy && transcript ? <Button variant="quiet" title={language === 'ta' ? 'படிகளை மறை' : language === 'hi' ? 'चरण छिपाएँ' : 'Hide processing steps'} onPress={() => setShowProcessingDetails(false)} /> : null}
      </View> : null}
      {busy && !recorderState.isRecording ? <Button variant="quiet" title={words.stopProcessing} onPress={stopProcessing} /> : null}
      {uri && !recorderState.isRecording ? (
        <Button variant="quiet" title={playerStatus.playing ? words.pause : words.play} onPress={() => playerStatus.playing ? player.pause() : player.play()} />
      ) : null}
      {languageWarning ? <ThemedText role="alert">{language === 'ta' ? 'பதிவின் மொழியைத் தவறாகப் புரிந்திருக்கலாம். சொற்களைச் சரிபார்க்கவும் அல்லது வேறு பேசும் மொழியில் மீண்டும் முயலவும்.' : language === 'hi' ? 'रिकॉर्डिंग की भाषा गलत समझी हो सकती है। शब्द जाँचें या दूसरी बोलने की भाषा चुनें।' : 'We may have misunderstood the recording. Check the words or try another speaking language.'}</ThemedText> : null}
      <Field label={transcript ? (language === 'ta' ? 'நாங்கள் கேட்டது' : language === 'hi' ? 'हमने जो सुना' : 'What we heard') : words.transcript} value={transcript} onChangeText={(value) => { requestId.current += 1; activeRequest.current?.abort(); activeRequest.current = null; setTranscript(value); setCandidate(null); setInterpretation(null); setValidationIssues([]); setLanguageWarning(false); setBusy(false); setProcessing(null); }} multiline numberOfLines={4} maxLength={12000} />
      <Button variant="secondary" title={words.transcribe} onPress={interpret} loading={busy} disabled={!incomeStreamId || !transcript.trim() || languageWarning} />
      {uri && !busy ? <Button variant="secondary" title={language === 'ta' ? 'இதே பதிவை மீண்டும் எழுத்தாக்கு (சொற்களை மாற்றும்)' : language === 'hi' ? 'इसी रिकॉर्डिंग को फिर लिखें (शब्द बदलेंगे)' : 'Transcribe again (replace words)'} onPress={retryAudio} /> : null}
      {uri && !busy ? <Button variant="quiet" title={language === 'ta' ? 'மீண்டும் பதிவு செய்' : language === 'hi' ? 'फिर रिकॉर्ड करें' : 'Record again'} onPress={start} /> : null}
      {uri ? (
        <>
          <Button variant="quiet" title={words.cancel} onPress={discard} />
        </>
      ) : null}
      {candidate ? (
        <View style={styles.review}>
          <ThemedText variant="bodyStrong">{words.review}</ThemedText>
          {!interpretation?.safeForWorkCapture ? <ThemedText role="alert">{language === 'ta' ? 'சேமிப்பதற்கு முன் விடுபட்ட விவரங்களைச் சரிபார்த்து நிரப்பவும்.' : language === 'hi' ? 'सहेजने से पहले छूटी हुई जानकारी जाँचें और भरें।' : 'Some details need your review before saving.'}</ThemedText> : null}
          {interpretation?.reviewReasons?.map((reason) => <ThemedText key={reason}>{reason}</ThemedText>)}
          {candidate.customerName ? <ThemedText>{labels.customer}: {candidate.customerName}</ThemedText> : null}
          {candidate.workDescription ? <ThemedText>{labels.activity}: {candidate.workDescription}</ThemedText> : null}
          {candidate.agreedAmountPaise !== null ? <ThemedText>{labels.work}: ₹{(candidate.agreedAmountPaise / 100).toFixed(2)}</ThemedText> : null}
          {candidate.payments.filter((payment) => payment.status === 'REPORTED_RECEIVED').map((payment, index) => <ThemedText key={`${index}-${payment.paymentMethod}`}>{labels.payment} · {payment.paymentMethod}: ₹{(payment.amountPaise / 100).toFixed(2)}</ThemedText>)}
          <ThemedText>{labels.received}: ₹{(receivedPaise / 100).toFixed(2)}</ThemedText>
          {duePaise !== null ? <ThemedText>{labels.due}: ₹{(duePaise / 100).toFixed(2)}</ThemedText> : null}
          {(candidate.conflictingFields.length > 0 || validationIssues.length > 0) && !interpretation?.reviewReasons?.length ? <ThemedText role="alert">{language === 'ta' ? 'சில விவரங்கள் பொருந்தவில்லை. சேமிப்பதற்கு முன் சரிபார்க்கவும்.' : language === 'hi' ? 'कुछ विवरण मेल नहीं खाते। सहेजने से पहले जाँचें।' : 'Some details do not agree. Check them before saving.'}</ThemedText> : null}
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
  progress: { gap: spacing.xs, padding: spacing.sm, backgroundColor: colors.surface, borderRadius: 12 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  activeDot: { color: colors.brand },
  doneDot: { color: colors.brand, width: 18 },
  failedDot: { color: colors.disputed, width: 18 },
  waitingDot: { color: colors.inkSoft, width: 18 },
  waitingLabel: { color: colors.inkSoft },
  activeLabel: { color: colors.brand },
}));
