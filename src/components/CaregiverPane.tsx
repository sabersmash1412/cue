"use client";

import React, { useState } from "react";
import {
  Volume2,
  Languages,
  Ear,
  Eye,
  Hand,
  UserCheck,
  Sparkles,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Edit3,
  Plus,
  Loader2,
  Clock,
  BrainCircuit,
} from "lucide-react";
import type {
  EvidenceSignal,
  HandoverSummary,
  InferenceResponse,
  PatientProfile,
} from "@/types/cure";
import { DecisionsMeter } from "./DecisionsMeter";

export interface ConfirmedBridgeState {
  intent: string;
  caregiverMessage: string;
  translatedText: string;
  caregiverLanguage: string;
  status: "confirmed" | "escalated" | "corrected";
  audioBase64?: string | null;
  mimeType?: string;
  usedFallback?: boolean;
  isSynthesizing?: boolean;
}

export interface CaregiverPaneProps {
  patientProfile: PatientProfile | null;
  caregiverLanguage: string;
  onChangeLanguage: (lang: string) => void;
  inference: InferenceResponse | null;
  isInferring: boolean;
  confirmedBridge: ConfirmedBridgeState | null;
  onPlayAudio: (bridge: ConfirmedBridgeState) => void;
  isPlayingAudio: boolean;
  onCorrectInteraction: (
    interactionId: string,
    nurseNote: string,
    newCue?: string
  ) => Promise<void>;
  handover: HandoverSummary | null;
  isGeneratingHandover: boolean;
  onGenerateHandover: () => Promise<void>;
}

const LANGUAGE_OPTIONS = [
  { code: "en", label: "English", short: "EN" },
  { code: "ms", label: "Bahasa Melayu", short: "MS" },
  { code: "zh", label: "Mandarin (中文)", short: "ZH" },
  { code: "ta", label: "Tamil (தமிழ்)", short: "TA" },
];

const MODALITY_META: Record<
  EvidenceSignal["modality"],
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    pillClass: string;
  }
> = {
  audio: {
    label: "Audio",
    icon: Ear,
    pillClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  visual: {
    label: "Visual",
    icon: Eye,
    pillClass: "bg-violet-50 text-violet-800 border-violet-200",
  },
  gesture: {
    label: "Gesture",
    icon: Hand,
    pillClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  context: {
    label: "Context",
    icon: UserCheck,
    pillClass: "bg-teal-50 text-teal-800 border-teal-200",
  },
};

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export function CaregiverPane({
  patientProfile,
  caregiverLanguage,
  onChangeLanguage,
  inference,
  isInferring,
  confirmedBridge,
  onPlayAudio,
  isPlayingAudio,
  onCorrectInteraction,
  handover,
  isGeneratingHandover,
  onGenerateHandover,
}: CaregiverPaneProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nurseNoteInput, setNurseNoteInput] = useState("");
  const [newCueInput, setNewCueInput] = useState("");
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);

  const groupedEvidence = React.useMemo(() => {
    const groups: Record<EvidenceSignal["modality"], EvidenceSignal[]> = {
      audio: [],
      visual: [],
      gesture: [],
      context: [],
    };
    if (!inference?.evidence) return groups;
    for (const item of inference.evidence) {
      if (groups[item.modality]) {
        groups[item.modality].push(item);
      }
    }
    return groups;
  }, [inference]);

  const handleOpenCorrection = (id: string, existingNote?: string) => {
    setEditingId(id);
    setNurseNoteInput(existingNote ?? "");
    setNewCueInput("");
  };

  const handleSaveCorrection = async (id: string) => {
    if (!nurseNoteInput.trim() && !newCueInput.trim()) return;
    setIsSavingCorrection(true);
    try {
      await onCorrectInteraction(
        id,
        nurseNoteInput.trim(),
        newCueInput.trim() || undefined
      );
      setEditingId(null);
      setNurseNoteInput("");
      setNewCueInput("");
    } finally {
      setIsSavingCorrection(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-sm">
      {/* Pane Header + Language Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Caregiver Station &amp; AI X-Ray
            </h2>
            <p className="text-xs text-slate-500">
              Multimodal evidence, calibrated gating &amp; translated voice bridge
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Languages className="h-4 w-4 text-slate-400" />
          <label htmlFor="caregiver-lang-select" className="sr-only">
            Caregiver Language
          </label>
          <select
            id="caregiver-lang-select"
            value={caregiverLanguage}
            onChange={(e) => onChangeLanguage(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-2xs transition focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            {LANGUAGE_OPTIONS.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Confirmed Request & Voice Bridge Card */}
      {confirmedBridge && (
        <div
          className={`rounded-xl border p-4 transition-all ${
            confirmedBridge.status === "escalated"
              ? "border-rose-200 bg-rose-50/70"
              : "border-emerald-200 bg-emerald-50/70"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {confirmedBridge.status === "escalated" ? (
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {confirmedBridge.status === "escalated"
                    ? "Urgent Nurse Escalation"
                    : "Confirmed Request & Voice Bridge"}
                </span>
                <span className="rounded-full bg-white/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 border border-slate-200">
                  {confirmedBridge.caregiverLanguage.toUpperCase()}
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-900">
                {confirmedBridge.intent}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onPlayAudio(confirmedBridge)}
              disabled={confirmedBridge.isSynthesizing}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition disabled:opacity-60 ${
                confirmedBridge.status === "escalated"
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              {confirmedBridge.isSynthesizing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Synthesizing...
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  {isPlayingAudio ? "Playing..." : "Play Audio"}
                </>
              )}
            </button>
          </div>

          <div className="mt-3 rounded-lg bg-white/90 p-3 border border-slate-200/80">
            <p className="text-sm font-medium text-slate-900">
              “{confirmedBridge.translatedText}”
            </p>
            {confirmedBridge.caregiverLanguage !== "en" &&
              confirmedBridge.caregiverMessage !== confirmedBridge.translatedText && (
                <p className="mt-1 text-xs text-slate-500">
                  EN: {confirmedBridge.caregiverMessage}
                </p>
              )}
            {confirmedBridge.usedFallback && (
              <p className="mt-1.5 text-[11px] text-amber-700">
                Using browser SpeechSynthesis fallback (Gemini TTS unavailable in
                current environment).
              </p>
            )}
          </div>
        </div>
      )}

      {/* Live AI X-Ray: Evidence Pills + DecisionsMeter */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Live Multimodal Evidence
          </h3>
          {isInferring && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Analyzing audio + visual cues...
            </span>
          )}
        </div>

        {!inference && !isInferring ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
            <Sparkles className="mx-auto h-5 w-5 text-slate-400" />
            <p className="mt-1.5 text-xs font-medium text-slate-600">
              No active bedside inference yet
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Trigger a 1-click clinical scenario or hold-to-speak on the Patient
              Tablet to inspect live evidence and Decisions API gating.
            </p>
          </div>
        ) : inference ? (
          <>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
              <p className="text-xs font-medium text-slate-700">
                {inference.summary}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  Object.keys(MODALITY_META) as Array<EvidenceSignal["modality"]>
                ).map((modality) => {
                  const signals = groupedEvidence[modality];
                  if (!signals || signals.length === 0) return null;
                  const meta = MODALITY_META[modality];
                  const Icon = meta.icon;

                  return (
                    <div
                      key={modality}
                      className="rounded-lg border border-slate-200/80 bg-white p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <Icon className="h-3.5 w-3.5" />
                        {meta.label}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {signals.map((sig, idx) => (
                          <span
                            key={`${modality}-${idx}`}
                            title={sig.detail}
                            className={`inline-flex flex-col rounded-md border px-2 py-1 text-[11px] leading-tight ${meta.pillClass}`}
                          >
                            <span className="font-semibold">{sig.label}</span>
                            {sig.detail && (
                              <span className="text-[10px] opacity-80">
                                {sig.detail}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <DecisionsMeter
              decisions={inference.decisions}
              routing={inference.routing}
              usedFallback={inference.usedFallback}
            />
          </>
        ) : null}
      </div>

      {/* Interaction History & Nurse Correction Feed */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Interaction History &amp; Nurse Corrections
          </h3>
          {patientProfile?.knownCues && patientProfile.knownCues.length > 0 && (
            <span className="text-[11px] text-slate-500">
              {patientProfile.knownCues.length} learned cues
            </span>
          )}
        </div>

        {patientProfile?.knownCues && patientProfile.knownCues.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {patientProfile.knownCues.map((cue, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200"
              >
                <Sparkles className="h-2.5 w-2.5 text-indigo-500" />
                {cue}
              </span>
            ))}
          </div>
        )}

        <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
          {!patientProfile?.recentInteractions?.length ? (
            <p className="text-xs text-slate-400 italic">
              No recent interactions recorded.
            </p>
          ) : (
            patientProfile.recentInteractions.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        item.status === "escalated"
                          ? "bg-rose-100 text-rose-700"
                          : item.status === "corrected"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {item.status}
                    </span>
                    <span className="font-semibold text-slate-800">
                      {item.confirmedIntent}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {formatTime(item.timestamp)}
                  </span>
                </div>

                <p className="text-slate-600">
                  <span className="font-medium text-slate-500">Cue:</span>{" "}
                  {item.patientPrompt}
                </p>
                <p className="text-slate-700">
                  <span className="font-medium text-slate-500">
                    Translated ({item.caregiverLanguage.toUpperCase()}):
                  </span>{" "}
                  {item.translatedText}
                </p>

                {item.nurseNote && (
                  <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900 border border-amber-200/70">
                    <span className="font-semibold">Nurse note:</span>{" "}
                    {item.nurseNote}
                  </p>
                )}

                {editingId === item.id ? (
                  <div className="mt-2 space-y-2 rounded-lg border border-indigo-200 bg-white p-2.5">
                    <input
                      type="text"
                      value={nurseNoteInput}
                      onChange={(e) => setNurseNoteInput(e.target.value)}
                      placeholder="Correction note (e.g. Wanted warm water, not cold)"
                      className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newCueInput}
                      onChange={(e) => setNewCueInput(e.target.value)}
                      placeholder="Optional new patient cue to remember (e.g. 'wa' + cup = warm water)"
                      className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSavingCorrection}
                        onClick={() => handleSaveCorrection(item.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {isSavingCorrection ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                        Save Correction
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenCorrection(item.id, item.nurseNote)
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 transition"
                    >
                      <Edit3 className="h-3 w-3" />
                      Mark Corrected / Add Cue
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Shift Handover (Managed Agent) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-600" />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Shift Handover (Managed Agent)
              </h3>
              <p className="text-[11px] text-slate-500">
                Generates SBAR clinical summary &amp; updated communication cues
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onGenerateHandover}
            disabled={isGeneratingHandover}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
          >
            {isGeneratingHandover ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Generating SBAR...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Generate SBAR Handover
              </>
            )}
          </button>
        </div>

        {handover && (
          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  ["Situation", handover.sbar.situation],
                  ["Background", handover.sbar.background],
                  ["Assessment", handover.sbar.assessment],
                  ["Recommendation", handover.sbar.recommendation],
                ] as const
              ).map(([title, body]) => (
                <div
                  key={title}
                  className="rounded-lg border border-slate-200 bg-white p-2.5"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                    {title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {body}
                  </p>
                </div>
              ))}
            </div>

            {handover.updatedCues?.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Updated Patient Cues
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {handover.updatedCues.map((cue, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800 border border-indigo-200"
                    >
                      {cue}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <span className="font-mono text-[10px] text-slate-400">
                Generated by: {handover.generatedBy}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
