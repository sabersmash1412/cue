'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Droplets,
  HandHeart,
  HeartPulse,
  HelpCircle,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  VideoOff,
  XCircle,
} from 'lucide-react';
import type {
  InferenceResponse,
  IntentCandidate,
  PatientProfile,
} from '@/types/cure';
import {
  SCENARIOS,
  generateScenarioAudioBase64,
  generateScenarioImageBase64,
  type ClinicalScenario,
  type ScenarioType,
} from '@/lib/scenarios';

export interface InferencePayload {
  audioBase64?: string;
  audioMimeType?: string;
  imageBase64?: string;
  imageMimeType?: string;
  textHint?: string;
  scenarioId?: ScenarioType;
}

export interface PatientPaneProps {
  patientProfile: PatientProfile | null;
  caregiverLanguage: string;
  inference: InferenceResponse | null;
  isInferring: boolean;
  onRunInference: (payload: InferencePayload) => void | Promise<void>;
  onConfirm: (
    candidate: IntentCandidate | null,
    status: 'confirmed' | 'escalated' | 'corrected'
  ) => void | Promise<void>;
  onReset: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      } else {
        reject(new Error('Failed to encode audio blob'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function getCategoryIcon(category: IntentCandidate['category']) {
  switch (category) {
    case 'hydration':
      return <Droplets className="h-6 w-6 text-sky-600" />;
    case 'pain':
      return <HeartPulse className="h-6 w-6 text-rose-600" />;
    case 'comfort':
      return <HandHeart className="h-6 w-6 text-amber-600" />;
    default:
      return <HelpCircle className="h-6 w-6 text-indigo-600" />;
  }
}

export default function PatientPane({
  patientProfile,
  caregiverLanguage,
  inference,
  isInferring,
  onRunInference,
  onConfirm,
  onReset,
}: PatientPaneProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const pointerDownTimeRef = useRef<number>(0);
  const wasRecordingOnDownRef = useRef<boolean>(false);

  const [cameraStatus, setCameraStatus] = useState<
    'initializing' | 'ready' | 'denied'
  >('initializing');
  const [micError, setMicError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [capturedPreview, setCapturedPreview] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
    label: string;
  } | null>(null);
  const [activeScenarioId, setActiveScenarioId] =
    useState<ScenarioType | null>(null);
  const [communicatedStatus, setCommunicatedStatus] = useState<
    'confirmed' | 'escalated' | 'corrected' | null
  >(null);

  const startCamera = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraStatus('denied');
      return;
    }
    setCameraStatus('initializing');
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraStatus('ready');
    } catch {
      setCameraStatus('denied');
    }
  }, []);

  useEffect(() => {
    startCamera();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [startCamera]);

  // Reset local communicated banner whenever a new inference arrives or is cleared
  useEffect(() => {
    if (isInferring || !inference) {
      setCommunicatedStatus(null);
    }
  }, [isInferring, inference]);

  const captureVideoFrame = useCallback((): {
    base64: string;
    mimeType: string;
    dataUrl: string;
  } | null => {
    const video = videoRef.current;
    if (!video || cameraStatus !== 'ready' || video.videoWidth === 0) {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    const frame = { base64, mimeType: 'image/jpeg', dataUrl };
    setCapturedPreview({ ...frame, label: 'Captured Webcam Frame' });
    setActiveScenarioId(null);
    return frame;
  }, [cameraStatus]);

  const startRecording = useCallback(async () => {
    setMicError(null);
    setCommunicatedStatus(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicError(
        'Microphone recording is not supported in this browser. Use a 1-Click Scenario below.'
      );
      return;
    }

    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(audioStream, { mimeType: preferredMime })
        : new MediaRecorder(audioStream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        audioStream.getTracks().forEach((t) => t.stop());
        setIsRecording(false);

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size === 0) return;

        try {
          const audioBase64 = await blobToBase64(blob);
          const freshFrame = captureVideoFrame();
          const imageBase64 = freshFrame?.base64 ?? capturedPreview?.base64;
          const imageMimeType =
            freshFrame?.mimeType ?? capturedPreview?.mimeType;

          await onRunInference({
            audioBase64,
            audioMimeType: mimeType.split(';')[0],
            imageBase64,
            imageMimeType,
          });
        } catch {
          setMicError('Could not process recorded audio. Please try again.');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setIsRecording(false);
      setMicError(
        'Microphone permission denied. Please allow mic access or use a 1-Click Scenario.'
      );
    }
  }, [captureVideoFrame, capturedPreview, onRunInference]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
  }, []);

  const handleMicPointerDown = () => {
    if (isInferring) return;
    pointerDownTimeRef.current = Date.now();
    wasRecordingOnDownRef.current = isRecording;
    if (!isRecording) {
      void startRecording();
    }
  };

  const handleMicPointerUp = () => {
    if (isInferring) return;
    if (wasRecordingOnDownRef.current) {
      stopRecording();
      return;
    }
    const heldMs = Date.now() - pointerDownTimeRef.current;
    if (heldMs > 350 && isRecording) {
      stopRecording();
    }
  };

  const handleScenarioClick = async (scenario: ClinicalScenario) => {
    if (isInferring) return;
    setMicError(null);
    setCommunicatedStatus(null);
    setActiveScenarioId(scenario.id);

    const audioBase64 = generateScenarioAudioBase64(scenario.id);
    const imageBase64 = generateScenarioImageBase64(scenario.id);

    if (imageBase64) {
      setCapturedPreview({
        base64: imageBase64,
        mimeType: 'image/png',
        dataUrl: `data:image/png;base64,${imageBase64}`,
        label: scenario.title,
      });
    }

    await onRunInference({
      audioBase64,
      audioMimeType: 'audio/wav',
      imageBase64: imageBase64 || undefined,
      imageMimeType: imageBase64 ? 'image/png' : undefined,
      textHint: scenario.spokenHint,
      scenarioId: scenario.id,
    });
  };

  const handleConfirmAction = async (
    candidate: IntentCandidate | null,
    status: 'confirmed' | 'escalated' | 'corrected'
  ) => {
    setCommunicatedStatus(status);
    await onConfirm(candidate, status);
  };

  const handleResetAll = () => {
    setCommunicatedStatus(null);
    setActiveScenarioId(null);
    setCapturedPreview(null);
    setMicError(null);
    onReset();
  };

  const stageStep = communicatedStatus ? 3 : inference ? 2 : 1;
  const topCandidate = inference?.candidates?.[0] ?? null;
  const secondCandidate = inference?.candidates?.[1] ?? null;

  return (
    <section
      aria-label="Patient Bedside Tablet"
      className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      {/* Pane Header & Patient Identity */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              Patient Bedside Tablet
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            {patientProfile
              ? `${patientProfile.name} (${patientProfile.age}) · ${patientProfile.condition}`
              : 'Loading patient profile...'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            Bridge → {caregiverLanguage.toUpperCase()}
          </span>
          {(inference || capturedPreview) && (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Infer -> Confirm -> Communicate Stepper */}
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-1.5 text-center text-xs font-semibold">
        <div
          className={`rounded-lg py-1.5 transition ${
            stageStep === 1
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-emerald-700 bg-emerald-50'
          }`}
        >
          1. Infer Signal
        </div>
        <div
          className={`rounded-lg py-1.5 transition ${
            stageStep === 2
              ? 'bg-sky-600 text-white shadow-xs'
              : stageStep > 2
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-slate-400'
          }`}
        >
          2. Confirm Intent
        </div>
        <div
          className={`rounded-lg py-1.5 transition ${
            stageStep === 3
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-400'
          }`}
        >
          3. Communicate
        </div>
      </div>

      {/* Live Webcam + Captured Frame Preview */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
        <div className="relative aspect-video overflow-hidden rounded-xl border border-slate-200 bg-slate-900 sm:col-span-3">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${
              cameraStatus === 'ready' ? 'block' : 'hidden'
            }`}
          />

          {cameraStatus !== 'ready' && (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-slate-300">
              <VideoOff className="h-8 w-8 text-slate-400" />
              <p className="text-xs font-medium">
                {cameraStatus === 'initializing'
                  ? 'Starting bedside camera...'
                  : 'Camera unavailable or permission denied. Use Voice or 1-Click Scenarios below.'}
              </p>
              {cameraStatus === 'denied' && (
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Camera
                </button>
              )}
            </div>
          )}

          {cameraStatus === 'ready' && (
            <button
              type="button"
              onClick={() => captureVideoFrame()}
              disabled={isInferring}
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-slate-900 disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" />
              Capture Frame
            </button>
          )}
        </div>

        {/* Active Multimodal Frame Slot */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:col-span-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Visual Context
          </span>
          {capturedPreview ? (
            <div className="mt-1.5 flex flex-1 flex-col gap-1.5">
              <img
                src={capturedPreview.dataUrl}
                alt={capturedPreview.label}
                className="h-24 w-full rounded-lg border border-slate-200 object-cover sm:h-28"
              />
              <p className="line-clamp-2 text-[11px] font-medium text-slate-700">
                {capturedPreview.label}
              </p>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center py-4 text-center text-xs text-slate-400">
              <Camera className="mb-1 h-5 w-5" />
              <span>Auto-captures on mic release or scenario click</span>
            </div>
          )}
        </div>
      </div>

      {/* Hold-to-Speak / Click-to-Toggle Microphone Button */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onPointerDown={handleMicPointerDown}
          onPointerUp={handleMicPointerUp}
          disabled={isInferring}
          className={`flex w-full select-none items-center justify-center gap-3 rounded-2xl px-6 py-4 text-base font-bold shadow-sm transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:text-lg ${
            isRecording
              ? 'animate-pulse bg-rose-600 text-white ring-4 ring-rose-200'
              : 'bg-sky-600 text-white hover:bg-sky-700'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-6 w-6 fill-current" />
              <span>Listening... Release or Tap to Send</span>
            </>
          ) : (
            <>
              <Mic className="h-6 w-6" />
              <span>Hold to Speak (or Tap to Toggle)</span>
            </>
          )}
        </button>

        {micError && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 border border-amber-200">
            {micError}
          </p>
        )}
      </div>

      {/* 3 Prominent 1-Click Clinical Scenarios */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
            <Sparkles className="h-3.5 w-3.5 text-sky-600" />
            1-Click Clinical Scenarios (Live Gemini Pipeline)
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {SCENARIOS.map((scenario) => {
            const isSelected = activeScenarioId === scenario.id;
            const colorStyles =
              scenario.badgeColor === 'emerald'
                ? 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-950'
                : scenario.badgeColor === 'amber'
                  ? 'border-amber-200 bg-amber-50/70 hover:bg-amber-100/80 text-amber-950'
                  : 'border-rose-200 bg-rose-50/70 hover:bg-rose-100/80 text-rose-950';

            return (
              <button
                key={scenario.id}
                type="button"
                disabled={isInferring}
                onClick={() => handleScenarioClick(scenario)}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition disabled:opacity-50 ${colorStyles} ${
                  isSelected ? 'ring-2 ring-sky-500 ring-offset-1' : ''
                }`}
              >
                <span className="text-xs font-bold leading-snug">
                  {scenario.title}
                </span>
                <span className="text-[11px] opacity-80">
                  {scenario.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* State Machine Output: Inferring / Confirm / Clarify / Escalate */}
      {isInferring && (
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-6 text-sky-900">
          <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
          <div className="text-sm font-semibold">
            Analyzing audio, bedside frame &amp; Decisions API safety gating...
          </div>
        </div>
      )}

      {!isInferring && inference && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-slate-200 bg-slate-50 p-4">
          {communicatedStatus && (
            <div
              className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-bold ${
                communicatedStatus === 'escalated'
                  ? 'bg-rose-600 text-white'
                  : communicatedStatus === 'corrected'
                    ? 'bg-amber-500 text-white'
                    : 'bg-emerald-600 text-white'
              }`}
            >
              <span>
                {communicatedStatus === 'confirmed' &&
                  'Confirmed & sent to Caregiver Voice Bridge.'}
                {communicatedStatus === 'escalated' &&
                  'Urgent Nurse Alert sent to Caregiver Station!'}
                {communicatedStatus === 'corrected' &&
                  'Marked for caregiver clarification.'}
              </span>
              <button
                type="button"
                onClick={handleResetAll}
                className="rounded-lg bg-white/20 px-2.5 py-1 text-xs font-semibold hover:bg-white/30"
              >
                New Request
              </button>
            </div>
          )}

          {/* Routing 1: Confirm Single */}
          {inference.routing === 'confirm_single' && topCandidate && (
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-xl bg-sky-50 p-2.5">
                    {getCategoryIcon(topCandidate.category)}
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                      Did you mean:
                    </span>
                    <h3 className="text-xl font-extrabold text-slate-900">
                      {topCandidate.intent}
                    </h3>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {topCandidate.description}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleConfirmAction(topCandidate, 'confirmed')}
                  className="flex items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 px-5 py-5 text-lg font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
                >
                  <CheckCircle2 className="h-7 w-7" />
                  YES, THAT&apos;S IT
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmAction(topCandidate, 'corrected')}
                  className="flex items-center justify-center gap-2.5 rounded-2xl bg-amber-600 px-5 py-5 text-lg font-extrabold text-white shadow-sm transition hover:bg-amber-700 active:scale-[0.99]"
                >
                  <XCircle className="h-7 w-7" />
                  NO, SOMETHING ELSE
                </button>
              </div>
            </div>
          )}

          {/* Routing 2: Clarify Top 2 */}
          {inference.routing === 'clarify_top_2' && (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-950">
                Please tap what you need:
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[topCandidate, secondCandidate]
                  .filter((c): c is IntentCandidate => Boolean(c))
                  .map((candidate, idx) => (
                    <button
                      key={candidate.id || idx}
                      type="button"
                      onClick={() =>
                        handleConfirmAction(candidate, 'confirmed')
                      }
                      className="flex flex-col items-start gap-2 rounded-2xl border-2 border-sky-200 bg-white p-4 text-left shadow-xs transition hover:border-sky-500 hover:bg-sky-50/40 active:scale-[0.99]"
                    >
                      <div className="flex w-full items-center justify-between">
                        <div className="rounded-xl bg-slate-100 p-2">
                          {getCategoryIcon(candidate.category)}
                        </div>
                        <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-800">
                          Option {idx + 1}
                        </span>
                      </div>
                      <h3 className="text-lg font-extrabold text-slate-900">
                        {candidate.intent}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {candidate.description}
                      </p>
                    </button>
                  ))}
              </div>

              <button
                type="button"
                onClick={() => handleConfirmAction(null, 'escalated')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-rose-300 bg-rose-50 px-4 py-3.5 text-base font-bold text-rose-800 transition hover:bg-rose-100"
              >
                <AlertTriangle className="h-5 w-5" />
                Neither — Get Nurse
              </button>
            </div>
          )}

          {/* Routing 3: Escalate to Nurse */}
          {inference.routing === 'escalate_to_nurse' && (
            <div className="flex flex-col gap-3 rounded-2xl border-2 border-rose-500 bg-rose-50 p-4">
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-rose-600 p-2.5 text-white">
                  <AlertTriangle className="h-7 w-7" />
                </div>
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
                    Urgent Pain / Safety Alert
                  </span>
                  <h3 className="text-xl font-extrabold text-rose-950">
                    {topCandidate?.intent || 'Possible Acute Pain or Distress'}
                  </h3>
                  <p className="mt-0.5 text-sm text-rose-900">
                    {inference.summary}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    handleConfirmAction(topCandidate, 'escalated')
                  }
                  className="flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-5 text-lg font-extrabold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.99]"
                >
                  <AlertTriangle className="h-6 w-6" />
                  Alert Nurse Now
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="flex items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-5 py-5 text-base font-bold text-slate-800 transition hover:bg-slate-100"
                >
                  False Alarm / I&apos;m Okay
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
