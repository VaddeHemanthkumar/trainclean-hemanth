import { AlertCircle, Loader2, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api, getCachedBackendMode, isBackendAvailable } from '../services/api';

type VoiceEngineMode = 'AI_MODEL' | 'BROWSER_MIC';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'audio/webm';
}

function appendTranscript(existing: string, addition: string): string {
  const cleanAddition = addition.trim();
  if (!cleanAddition) return existing;
  const cleanExisting = existing.trimEnd();
  if (!cleanExisting) return cleanAddition;
  return `${cleanExisting} ${cleanAddition}`;
}

export interface VoiceToTextButtonProps {
  currentValue: string;
  onTranscript: (nextValue: string) => void;
  roleContext: string;
  maxLength?: number;
  disabled?: boolean;
  compact?: boolean;
}

export function VoiceToTextButton({
  currentValue,
  onTranscript,
  roleContext,
  maxLength,
  disabled = false,
  compact = false,
}: VoiceToTextButtonProps) {
  const { token } = useAuth();
  const [backendReady, setBackendReady] = useState<boolean>(() => getCachedBackendMode() === 'remote');
  const [engineMode, setEngineMode] = useState<VoiceEngineMode>(() => {
    const cached = getCachedBackendMode();
    if (cached === 'standalone' && getSpeechRecognitionCtor()) return 'BROWSER_MIC';
    return 'AI_MODEL';
  });
  const [language, setLanguage] = useState<'en-IN' | 'hi-IN' | 'en-US'>('en-IN');
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastModelUsed, setLastModelUsed] = useState<string | null>(null);

  const latestValueRef = useRef(currentValue);
  latestValueRef.current = currentValue;

  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const isUnmountedRef = useRef(false);

  const hasSpeechRec = Boolean(getSpeechRecognitionCtor());
  const hasMediaRecorder =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  useEffect(() => {
    let active = true;
    isBackendAvailable().then((ok) => {
      if (!active) return;
      setBackendReady(ok);
      if (!ok && hasSpeechRec) {
        setEngineMode('BROWSER_MIC');
      }
    });
    return () => {
      active = false;
    };
  }, [hasSpeechRec]);

  useEffect(() => {
    if (!recording) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        speechRecRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const commitTranscript = (rawText: string) => {
    const next = appendTranscript(latestValueRef.current, rawText);
    const bounded = typeof maxLength === 'number' ? next.slice(0, maxLength) : next;
    onTranscriptRef.current(bounded);
  };

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startAiRecording = async () => {
    if (!hasMediaRecorder) {
      setError('Microphone recording is not available in this browser.');
      return;
    }
    setError(null);
    setInterimText('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickRecorderMimeType();
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopTracks();
        if (isUnmountedRef.current) return;
        setRecording(false);

        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
        if (blob.size < 256) {
          setError('Recording was empty. Hold a little longer while speaking.');
          return;
        }

        setTranscribing(true);
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(blob);
          });
          const res = await api.transcribeAudio(
            {
              audioBase64: dataUrl,
              mimeType: mimeType.split(';')[0],
              languageHint: language,
              roleContext,
            },
            token
          );
          if (!isUnmountedRef.current) {
            commitTranscript(res.text);
            setLastModelUsed(res.model);
          }
        } catch (err) {
          if (!isUnmountedRef.current) {
            const msg = err instanceof Error ? err.message : 'Unable to transcribe audio.';
            setError(msg);
          }
        } finally {
          if (!isUnmountedRef.current) {
            setTranscribing(false);
          }
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
    } catch (err) {
      stopTracks();
      setRecording(false);
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow mic access in browser settings.'
          : err instanceof Error
            ? err.message
            : 'Unable to access microphone.';
      setError(msg);
    }
  };

  const startBrowserSpeech = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Live Browser Speech-to-Text is not supported in this browser.');
      return;
    }
    setError(null);
    setInterimText('');
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = language;

      rec.onresult = (event) => {
        let finalChunk = '';
        let liveChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const txt = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += `${txt} `;
          } else {
            liveChunk += txt;
          }
        }
        if (finalChunk.trim()) {
          commitTranscript(finalChunk);
          setLastModelUsed('Browser Speech API');
        }
        setInterimText(liveChunk.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          setError('Microphone permission was denied. Allow mic access in browser settings.');
        } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setError(`Browser dictation error: ${ev.error}`);
        }
        setRecording(false);
        setInterimText('');
      };

      rec.onend = () => {
        if (!isUnmountedRef.current) {
          setRecording(false);
          setInterimText('');
        }
      };

      speechRecRef.current = rec;
      rec.start();
      setRecording(true);
    } catch (err) {
      setRecording(false);
      setError(err instanceof Error ? err.message : 'Unable to start browser voice recognition.');
    }
  };

  const handleToggle = () => {
    if (transcribing || disabled) return;
    if (recording) {
      if (engineMode === 'AI_MODEL') {
        mediaRecorderRef.current?.stop();
      } else {
        speechRecRef.current?.stop();
        setRecording(false);
        setInterimText('');
      }
      return;
    }

    if (engineMode === 'AI_MODEL') {
      void startAiRecording();
    } else {
      startBrowserSpeech();
    }
  };

  if (!hasMediaRecorder && !hasSpeechRec) {
    return (
      <span className="text-[11px] text-[#647A71]">
        Voice-to-Text unavailable in this browser
      </span>
    );
  }

  const canUseAi = backendReady && hasMediaRecorder;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {canUseAi && hasSpeechRec && !recording && !transcribing && (
          <select
            aria-label="Voice transcription engine"
            value={engineMode}
            onChange={(e) => {
              setError(null);
              setEngineMode(e.target.value as VoiceEngineMode);
            }}
            disabled={disabled}
            className="px-2 py-1 text-[11px] font-medium text-[#172B24] bg-[#F7F9F7] border border-[#CBD5CF] rounded-md"
          >
            <option value="AI_MODEL">AI Voice Model</option>
            <option value="BROWSER_MIC">Browser Live Mic</option>
          </select>
        )}

        <select
          aria-label="Voice input language"
          value={language}
          onChange={(e) => setLanguage(e.target.value as 'en-IN' | 'hi-IN' | 'en-US')}
          disabled={recording || transcribing || disabled}
          className="px-2 py-1 text-[11px] font-medium text-[#172B24] bg-[#F7F9F7] border border-[#CBD5CF] rounded-md"
        >
          <option value="en-IN">English (IN)</option>
          <option value="hi-IN">Hindi (IN)</option>
          <option value="en-US">English (US)</option>
        </select>

        <button
          type="button"
          onClick={handleToggle}
          disabled={disabled || transcribing}
          aria-pressed={recording}
          aria-label={recording ? 'Stop voice dictation' : 'Start voice-to-text dictation'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
            recording
              ? 'bg-[#B91C1C] text-white border-[#B91C1C] hover:bg-[#991B1B]'
              : transcribing
                ? 'bg-[#E6ECE8] text-[#4A6057] border-[#CBD5CF] cursor-wait'
                : 'bg-[#ECF8F2] text-[#0B3D2E] border-[#116B50]/35 hover:bg-[#DDF3E9]'
          } disabled:opacity-60`}
        >
          {transcribing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Transcribing...</span>
            </>
          ) : recording ? (
            <>
              <Square className="w-3 h-3 fill-current" />
              <span>
                Stop ({elapsedSec}s)
              </span>
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5 text-[#116B50]" />
              <span>{compact ? 'Voice' : 'Voice to Text'}</span>
            </>
          )}
        </button>

        {lastModelUsed && !recording && !transcribing && !error && (
          <span className="text-[11px] font-mono text-[#5B7068]">
            via {lastModelUsed}
          </span>
        )}
      </div>

      {interimText && (
        <div className="text-[11px] text-[#116B50] bg-[#ECF8F2] border border-[#116B50]/20 rounded px-2 py-1">
          Listening: {interimText}
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded px-2 py-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="flex-1">{error}</span>
          {engineMode === 'AI_MODEL' && hasSpeechRec && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setEngineMode('BROWSER_MIC');
              }}
              className="font-semibold underline text-[#0B3D2E]"
            >
              Use Browser Mic
            </button>
          )}
        </div>
      )}
    </div>
  );
}
