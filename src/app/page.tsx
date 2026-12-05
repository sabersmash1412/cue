"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { HeartHandshake, AlertCircle } from "lucide-react";
import type {
  HandoverSummary,
  InferenceResponse,
  IntentCandidate,
  PatientProfile,
} from "@/types/cure";
import PatientPane, { type InferencePayload } from "@/components/PatientPane";
import {
  CaregiverPane,
  type ConfirmedBridgeState,
} from "@/components/CaregiverPane";

const STATUS_PILLS = [
  { label: "Gemini 4", dotClass: "bg-indigo-500" },
  { label: "Decisions API", dotClass: "bg-emerald-500" },
  { label: "Gemini TTS", dotClass: "bg-sky-500" },
  { label: "Managed Agents", dotClass: "bg-violet-500" },
];

const SPEECH_LANG_MAP: Record<string, string> = {
  en: "en-US",
  ms: "ms-MY",
  zh: "zh-CN",
  ta: "ta-IN",
};

export default function HomePage() {
  const [patientProfile, setPatientProfile] = useState<PatientProfile | null>(
    null
  );
  const [caregiverLanguage, setCaregiverLanguage] = useState<string>("ms");
  const [inference, setInference] = useState<InferenceResponse | null>(null);
  const [isInferring, setIsInferring] = useState<boolean>(false);
  const [confirmedBridge, setConfirmedBridge] =
    useState<ConfirmedBridgeState | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [handover, setHandover] = useState<HandoverSummary | null>(null);
  const [isGeneratingHandover, setIsGeneratingHandover] =
    useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    async function loadInitialState() {
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        if (!res.ok) throw new Error(`Failed to load state (${res.status})`);
        const data = (await res.json()) as { profile?: PatientProfile };
        if (active && data.profile) {
          setPatientProfile(data.profile);
          if (data.profile.caregiverLanguage) {
            setCaregiverLanguage(data.profile.caregiverLanguage);
          }
        }
      } catch (err) {
        if (active) {
          setErrorBanner(
            err instanceof Error ? err.message : "Unable to load patient state"
          );
        }
      }
    }
    loadInitialState();
    return () => {
      active = false;
    };
  }, []);

  const playSpeechSynthesis = useCallback((text: string, lang: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setIsPlayingAudio(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = SPEECH_LANG_MAP[lang] ?? "en-US";
      utterance.rate = 0.95;
      utterance.onstart = () => setIsPlayingAudio(true);
      utterance.onend = () => setIsPlayingAudio(false);
      utterance.onerror = () => setIsPlayingAudio(false);
      setIsPlayingAudio(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsPlayingAudio(false);
    }
  }, []);

  const handlePlayAudio = useCallback(
    (bridge: ConfirmedBridgeState) => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }

      if (bridge.audioBase64 && !bridge.usedFallback) {
        try {
          const mime = bridge.mimeType || "audio/wav";
          const audio = new Audio(`data:${mime};base64,${bridge.audioBase64}`);
          audioRef.current = audio;
          setIsPlayingAudio(true);
          audio.onended = () => setIsPlayingAudio(false);
          audio.onerror = () => {
            setIsPlayingAudio(false);
            playSpeechSynthesis(
              bridge.translatedText,
              bridge.caregiverLanguage
            );
          };
          void audio.play().catch(() => {
            setIsPlayingAudio(false);
            playSpeechSynthesis(
              bridge.translatedText,
              bridge.caregiverLanguage
            );
          });
          return;
        } catch {
          // Fall through to Web Speech API fallback
        }
      }

      playSpeechSynthesis(bridge.translatedText, bridge.caregiverLanguage);
    },
    [playSpeechSynthesis]
  );

  const handleChangeLanguage = useCallback(async (lang: string) => {
    setCaregiverLanguage(lang);
    try {
      const res = await fetch("/api/state", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caregiverLanguage: lang }),
      });
      if (res.ok) {
        const data = (await res.json()) as { profile?: PatientProfile };
        if (data.profile) {
          setPatientProfile(data.profile);
        }
      }
    } catch {
      // Keep optimistic language selection
    }
  }, []);

  const handleRunInference = useCallback(
    async (payload: InferencePayload) => {
      setIsInferring(true);
      setErrorBanner(null);
      try {
        const res = await fetch("/api/infer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            caregiverLanguage,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(errData.error || `Inference failed (${res.status})`);
        }
        const data = (await res.json()) as InferenceResponse;
        setInference(data);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Inference request failed"
        );
      } finally {
        setIsInferring(false);
      }
    },
    [caregiverLanguage]
  );

  const handleConfirm = useCallback(
    async (
      candidate: IntentCandidate | null,
      status: "confirmed" | "escalated" | "corrected"
    ) => {
      setErrorBanner(null);
      const intent =
        candidate?.intent ??
        (status === "escalated"
          ? "Urgent Nurse Assistance Requested"
          : "Caregiver Attention Needed");
      const caregiverMessage =
        candidate?.caregiverMessage ??
        (status === "escalated"
          ? "Patient triggered an urgent pain or safety alert and needs immediate nurse evaluation."
          : "Patient is requesting assistance at the bedside.");
      const patientPrompt =
        inference?.summary ?? "Multimodal bedside communication cue";

      try {
        const confirmRes = await fetch("/api/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: inference?.sessionId,
            intent,
            caregiverMessage,
            patientPrompt,
            status,
            caregiverLanguage,
          }),
        });
        if (!confirmRes.ok) {
          throw new Error(`Confirmation failed (${confirmRes.status})`);
        }
        const confirmData = (await confirmRes.json()) as {
          profile?: PatientProfile;
          translatedText?: string;
        };

        if (confirmData.profile) {
          setPatientProfile(confirmData.profile);
        }

        const translatedText =
          confirmData.translatedText ?? caregiverMessage;

        const initialBridge: ConfirmedBridgeState = {
          intent,
          caregiverMessage,
          translatedText,
          caregiverLanguage,
          status,
          isSynthesizing: true,
        };
        setConfirmedBridge(initialBridge);

        const ttsRes = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: translatedText,
            lang: caregiverLanguage,
          }),
        });

        if (ttsRes.ok) {
          const ttsData = (await ttsRes.json()) as {
            audioBase64?: string;
            mimeType?: string;
            usedFallback?: boolean;
          };
          const readyBridge: ConfirmedBridgeState = {
            ...initialBridge,
            audioBase64: ttsData.audioBase64 ?? null,
            mimeType: ttsData.mimeType ?? "audio/wav",
            usedFallback: Boolean(ttsData.usedFallback),
            isSynthesizing: false,
          };
          setConfirmedBridge(readyBridge);
          handlePlayAudio(readyBridge);
        } else {
          const fallbackBridge: ConfirmedBridgeState = {
            ...initialBridge,
            usedFallback: true,
            isSynthesizing: false,
          };
          setConfirmedBridge(fallbackBridge);
          handlePlayAudio(fallbackBridge);
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to confirm request"
        );
      }
    },
    [caregiverLanguage, handlePlayAudio, inference]
  );

  const handleCorrectInteraction = useCallback(
    async (interactionId: string, nurseNote: string, newCue?: string) => {
      setErrorBanner(null);
      try {
        const res = await fetch("/api/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            interactionId,
            status: "corrected",
            nurseNote,
            addCue: newCue,
            caregiverLanguage,
          }),
        });
        if (!res.ok) {
          throw new Error(`Correction failed (${res.status})`);
        }
        const data = (await res.json()) as { profile?: PatientProfile };
        if (data.profile) {
          setPatientProfile(data.profile);
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to save nurse correction"
        );
      }
    },
    [caregiverLanguage]
  );

  const handleGenerateHandover = useCallback(async () => {
    setIsGeneratingHandover(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/handover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        throw new Error(`Handover generation failed (${res.status})`);
      }
      const data = (await res.json()) as HandoverSummary;
      setHandover(data);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to generate SBAR handover"
      );
    } finally {
      setIsGeneratingHandover(false);
    }
  }, []);

  const handleReset = useCallback(() => {
    setInference(null);
    setErrorBanner(null);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Clinical Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-indigo-600 text-white shadow-xs">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  Cure
                </h1>
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal-700 border border-teal-200">
                  Clinical Bridge
                </span>
              </div>
              <p className="text-xs italic text-slate-500">
                “A communication bridge for people whose voices aren&apos;t being
                heard”
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_PILLS.map((pill) => (
              <span
                key={pill.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${pill.dotClass}`} />
                {pill.label}
              </span>
            ))}
          </div>
        </div>
      </header>

      {/* Main Dual-Pane Workspace */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6">
        {errorBanner && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="rounded px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Left Pane: Patient Bedside Tablet */}
          <div className="lg:col-span-6">
            <PatientPane
              patientProfile={patientProfile}
              caregiverLanguage={caregiverLanguage}
              inference={inference}
              isInferring={isInferring}
              onRunInference={handleRunInference}
              onConfirm={handleConfirm}
              onReset={handleReset}
            />
          </div>

          {/* Right Pane: Caregiver Station & AI X-Ray */}
          <div className="lg:col-span-6">
            <CaregiverPane
              patientProfile={patientProfile}
              caregiverLanguage={caregiverLanguage}
              onChangeLanguage={handleChangeLanguage}
              inference={inference}
              isInferring={isInferring}
              confirmedBridge={confirmedBridge}
              onPlayAudio={handlePlayAudio}
              isPlayingAudio={isPlayingAudio}
              onCorrectInteraction={handleCorrectInteraction}
              handover={handover}
              isGeneratingHandover={isGeneratingHandover}
              onGenerateHandover={handleGenerateHandover}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
