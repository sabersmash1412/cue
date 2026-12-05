import { GoogleGenAI } from "@google/genai";
import type { FauMetric } from "@/src/lib/facs";

export const COACH_TTS_MODEL = "gemini-3.8-flash-tts";
export const CLINICAL_PRIMARY_MODEL = "gemini-4-hydrogen";
export const CLINICAL_FALLBACK_MODEL = "gemini-3.8-flash";
export const MANAGED_AGENT_MODEL = "antigravity-preview-09-2026";

export type CoachTtsRequest = {
  text: string;
  style?: string;
};

export type CoachTtsResponse = {
  audioBase64: string | null;
  mimeType: string | null;
  usedFallback: boolean;
};

export type AnalyzeSessionRequest = {
  frameBase64?: string;
  frameMimeType?: string;
  metrics: FauMetric[];
  overallSymmetryScore: number;
  synkinesisRatio?: number;
  exerciseName?: string;
};

export type SynkinesisRisk = "low" | "moderate" | "high";

export type AnalyzeSessionResponse = {
  feedback: string;
  synkinesisRisk: SynkinesisRisk;
  nextMicroExercise: string;
  encouragement: string;
  usedFallback: boolean;
};

export type DiarySessionInput = {
  id?: string;
  dateKey?: string;
  createdAt?: string;
  overallSymmetryScore: number;
  qualityScore?: number;
  notes?: string | null;
  metrics: FauMetric[];
};

export type AuTrend = {
  au: string;
  label: string;
  trend: "improving" | "stable" | "needs_attention";
  latestScore: number;
  delta: number;
};

export type DiaryReportResponse = {
  estimatedGrade: string;
  sunnybrookNote: string;
  auTrends: AuTrend[];
  clinicalSummary: string;
  nextWeekPlan: string[];
  generatedBy: string;
};

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

export function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as { status?: number; code?: number; message?: string };
  if (candidate.status === 429 || candidate.code === 429) {
    return true;
  }
  const msg = (candidate.message ?? "").toLowerCase();
  return msg.includes("429") || msg.includes("resource_exhausted") || msg.includes("quota") || msg.includes("rate limit");
}

function extractJsonObject<T>(raw: string): T | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function pcm16ToWavBase64(pcmBase64: string, sampleRate = 24000, channels = 1): string {
  const pcmBuffer = Buffer.from(pcmBase64, "base64");
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]).toString("base64");
}

export async function generateCoachTts({ text, style }: CoachTtsRequest): Promise<CoachTtsResponse> {
  const cleanText = text.trim();
  if (!cleanText) {
    return { audioBase64: null, mimeType: null, usedFallback: true };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return { audioBase64: null, mimeType: null, usedFallback: true };
  }

  const prompt = style
    ? `Speak in a ${style} clinical neuromuscular rehab coach tone. Read clearly and calmly: ${cleanText}`
    : `Speak in a warm, calm, encouraging physical therapist tone. Read clearly: ${cleanText}`;

  try {
    const response = await ai.models.generateContent({
      model: COACH_TTS_MODEL,
      contents: prompt,
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: "Aoede"
            }
          }
        }
      }
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const rawMime = part.inlineData.mimeType ?? "audio/L16;codec=pcm;rate=24000";
        if (rawMime.includes("L16") || rawMime.toLowerCase().includes("pcm")) {
          const rateMatch = rawMime.match(/rate=(\d+)/i);
          const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
          return {
            audioBase64: pcm16ToWavBase64(part.inlineData.data, sampleRate, 1),
            mimeType: "audio/wav",
            usedFallback: false
          };
        }
        return {
          audioBase64: part.inlineData.data,
          mimeType: rawMime,
          usedFallback: false
        };
      }
    }

    return { audioBase64: null, mimeType: null, usedFallback: true };
  } catch (error) {
    console.warn("[symmetra-gemini] coach-tts fallback:", error);
    return { audioBase64: null, mimeType: null, usedFallback: true };
  }
}

function buildDeterministicSessionFallback(input: AnalyzeSessionRequest): AnalyzeSessionResponse {
  const synkinesisRatio = input.synkinesisRatio ?? 0;
  const sorted = [...input.metrics].sort((a, b) => a.symmetryScore - b.symmetryScore);
  const weakest = sorted[0];

  let synkinesisRisk: SynkinesisRisk = "low";
  if (synkinesisRatio >= 0.25) {
    synkinesisRisk = "high";
  } else if (synkinesisRatio >= 0.12) {
    synkinesisRisk = "moderate";
  }

  const exerciseLabel = input.exerciseName ?? "facial symmetry check-in";
  const feedback = weakest
    ? `During ${exerciseLabel}, ${weakest.label} (${weakest.au}) showed the widest gap at ${weakest.symmetryScore}% symmetry${weakest.affectedSide !== "balanced" ? ` (${weakest.affectedSide} side)` : ""}. Keep movement slow and low-effort.`
    : `Overall symmetry reached ${input.overallSymmetryScore}%. Focus on smooth, controlled movement without straining.`;

  const nextMicroExercise =
    synkinesisRisk === "high"
      ? "Pause for 3 slow diaphragmatic breaths, relax the cheek and eyelid completely, then perform a 30% effort gentle smile."
      : weakest?.au === "AU1"
        ? "Place two fingers lightly on the brow and practice 5 slow, 40% effort inner-brow lifts without squinting."
        : "Practice 5 slow, symmetric 50% effort lip-corner lifts while keeping both eyes softly open.";

  const encouragement =
    input.overallSymmetryScore >= 85
      ? "Strong, steady control today — your consistency is building clean motor patterns."
      : "Great effort staying gentle and mindful; small controlled reps retrain symmetry best.";

  return {
    feedback,
    synkinesisRisk,
    nextMicroExercise,
    encouragement,
    usedFallback: true
  };
}

export async function analyzeSessionWithGemini(input: AnalyzeSessionRequest): Promise<AnalyzeSessionResponse> {
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicSessionFallback(input);
  }

  const prompt = [
    "You are Symmetra, a clinical neuromuscular facial rehabilitation coach specializing in Bell's palsy and synkinesis prevention.",
    "Analyze the patient's current exercise metrics (and attached webcam frame if provided) and respond ONLY with a valid JSON object with exact keys:",
    '- "feedback": concise 1-2 sentence clinical coaching cue referencing specific AUs and avoiding forceful over-recruitment.',
    '- "synkinesisRisk": one of "low", "moderate", "high".',
    '- "nextMicroExercise": one specific, gentle 15-second micro-exercise tailored to the weakest AU or synkinesis.',
    '- "encouragement": one warm, supportive sentence.',
    "",
    `Exercise: ${input.exerciseName ?? "General symmetry check-in"}`,
    `Overall symmetry score: ${input.overallSymmetryScore}%`,
    `AU43 eye-closure synkinesis ratio: ${input.synkinesisRatio !== undefined ? input.synkinesisRatio.toFixed(3) : "not provided"}`,
    `FACS metrics: ${JSON.stringify(input.metrics)}`
  ].join("\n");

  const contents: Array<string | { inlineData: { data: string; mimeType: string } }> = [prompt];
  if (input.frameBase64) {
    const cleanBase64 = input.frameBase64.replace(/^data:image\/\w+;base64,/, "");
    contents.push({
      inlineData: {
        data: cleanBase64,
        mimeType: input.frameMimeType ?? "image/jpeg"
      }
    });
  }

  const modelsToTry = [CLINICAL_PRIMARY_MODEL, CLINICAL_FALLBACK_MODEL];
  for (let i = 0; i < modelsToTry.length; i += 1) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: "application/json",
          temperature: 0.3
        }
      });

      const parsed = extractJsonObject<Partial<AnalyzeSessionResponse>>(response.text ?? "");
      if (parsed?.feedback && parsed?.nextMicroExercise && parsed?.encouragement) {
        const risk: SynkinesisRisk =
          parsed.synkinesisRisk === "high" || parsed.synkinesisRisk === "moderate" || parsed.synkinesisRisk === "low"
            ? parsed.synkinesisRisk
            : input.synkinesisRatio !== undefined && input.synkinesisRatio >= 0.25
              ? "high"
              : input.synkinesisRatio !== undefined && input.synkinesisRatio >= 0.12
                ? "moderate"
                : "low";

        return {
          feedback: parsed.feedback,
          synkinesisRisk: risk,
          nextMicroExercise: parsed.nextMicroExercise,
          encouragement: parsed.encouragement,
          usedFallback: false
        };
      }
    } catch (error) {
      if (i === 0 && isRateLimitError(error)) {
        console.warn(`[symmetra-gemini] ${model} rate-limited (429), falling back to ${CLINICAL_FALLBACK_MODEL}`);
        continue;
      }
      console.warn(`[symmetra-gemini] analyze-session error on ${model}:`, error);
      if (i === 0) {
        continue;
      }
    }
  }

  return buildDeterministicSessionFallback(input);
}

function buildDeterministicDiaryReport(sessions: DiarySessionInput[]): DiaryReportResponse {
  if (!sessions.length) {
    return {
      estimatedGrade: "Baseline Pending",
      sunnybrookNote: "No recorded sessions yet. Complete at least one guided check-in to establish your Sunnybrook-aligned baseline.",
      auTrends: [],
      clinicalSummary: "Complete daily 30-second check-ins to track AU1, AU9, AU12, and AU25 symmetry trends over time.",
      nextWeekPlan: [
        "Complete 1 gentle baseline check-in daily in even lighting.",
        "Keep facial efforts below 50% maximum to avoid synkinesis.",
        "Log any eyelid tightness or cheek fatigue in session notes."
      ],
      generatedBy: "deterministic-fallback"
    };
  }

  const ordered = [...sessions].sort((a, b) =>
    (a.createdAt ?? a.dateKey ?? "").localeCompare(b.createdAt ?? b.dateKey ?? "")
  );
  const latest = ordered[ordered.length - 1];
  const first = ordered[0];
  const avgScore = Math.round(
    ordered.reduce((sum, s) => sum + (s.overallSymmetryScore ?? 0), 0) / ordered.length
  );

  let estimatedGrade = "House-Brackmann Grade III (Moderate)";
  if (avgScore >= 90) {
    estimatedGrade = "House-Brackmann Grade I (Normal / Near-Normal)";
  } else if (avgScore >= 75) {
    estimatedGrade = "House-Brackmann Grade II (Mild Dysfunction)";
  } else if (avgScore >= 55) {
    estimatedGrade = "House-Brackmann Grade III (Moderate Dysfunction)";
  } else {
    estimatedGrade = "House-Brackmann Grade IV (Moderately Severe)";
  }

  const auMap = new Map<string, { au: string; label: string; scores: number[] }>();
  for (const session of ordered) {
    for (const metric of session.metrics ?? []) {
      const existing = auMap.get(metric.au) ?? { au: metric.au, label: metric.label, scores: [] };
      existing.scores.push(metric.symmetryScore);
      auMap.set(metric.au, existing);
    }
  }

  const auTrends: AuTrend[] = Array.from(auMap.values()).map((entry) => {
    const latestScore = entry.scores[entry.scores.length - 1] ?? 0;
    const firstScore = entry.scores[0] ?? latestScore;
    const delta = Math.round(latestScore - firstScore);
    const trend: AuTrend["trend"] =
      delta >= 3 ? "improving" : latestScore < 70 || delta <= -3 ? "needs_attention" : "stable";
    return {
      au: entry.au,
      label: entry.label,
      trend,
      latestScore: Math.round(latestScore),
      delta
    };
  });

  const scoreDelta = Math.round(latest.overallSymmetryScore - first.overallSymmetryScore);
  const sunnybrookNote = `Sunnybrook-aligned composite estimate: ${avgScore}/100 mean symmetry across ${ordered.length} session(s) (latest ${latest.overallSymmetryScore}%, ${scoreDelta >= 0 ? "+" : ""}${scoreDelta}% vs earliest).`;

  const weakestAu = [...auTrends].sort((a, b) => a.latestScore - b.latestScore)[0];
  const clinicalSummary = weakestAu
    ? `Across ${ordered.length} check-in(s), overall symmetry averaged ${avgScore}%. ${weakestAu.label} (${weakestAu.au}) is currently the lowest-scoring region at ${weakestAu.latestScore}% and should be prioritized with slow, low-effort mirror work.`
    : `Across ${ordered.length} check-in(s), overall symmetry averaged ${avgScore}% with steady neuromuscular control.`;

  return {
    estimatedGrade,
    sunnybrookNote,
    auTrends,
    clinicalSummary,
    nextWeekPlan: [
      "Perform 5-minute soft mirror therapy once daily at 30–50% effort.",
      weakestAu
        ? `Target ${weakestAu.label} (${weakestAu.au}) with slow, isolated holds and full relaxation between reps.`
        : "Maintain balanced upper and lower facial activation without jaw clenching.",
      "Pause immediately if involuntary eyelid narrowing (AU43 synkinesis) appears during smiling."
    ],
    generatedBy: "deterministic-fallback"
  };
}

export async function generateDiaryReport(sessions: DiarySessionInput[]): Promise<DiaryReportResponse> {
  if (!sessions.length) {
    return buildDeterministicDiaryReport(sessions);
  }

  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicDiaryReport(sessions);
  }

  const compactSessions = sessions.slice(-30).map((s) => ({
    dateKey: s.dateKey ?? s.createdAt ?? "unknown",
    overallSymmetryScore: s.overallSymmetryScore,
    qualityScore: s.qualityScore,
    notes: s.notes ?? null,
    metrics: (s.metrics ?? []).map((m) => ({
      au: m.au,
      label: m.label,
      symmetryScore: m.symmetryScore,
      affectedSide: m.affectedSide
    }))
  }));

  const prompt = [
    "You are Symmetra's clinical facial rehabilitation analyst. Analyze this longitudinal FACS symmetry diary and produce a structured clinical progress report.",
    "Respond ONLY with a valid JSON object with exact keys:",
    '- "estimatedGrade": string (e.g., "House-Brackmann Grade II (Mild Dysfunction)")',
    '- "sunnybrookNote": string (concise Sunnybrook Facial Grading System aligned note referencing rest/voluntary symmetry and synkinesis)',
    '- "auTrends": array of { "au": string, "label": string, "trend": "improving" | "stable" | "needs_attention", "latestScore": number, "delta": number }',
    '- "clinicalSummary": string (2-3 sentence patient-friendly & clinician-ready summary)',
    '- "nextWeekPlan": array of 3 concise actionable rehab steps for next week',
    "",
    `Sessions (${compactSessions.length}): ${JSON.stringify(compactSessions)}`
  ].join("\n");

  // 1. Try Managed Agent via Interactions API
  try {
    const interaction = await ai.interactions.create({
      agent: MANAGED_AGENT_MODEL,
      input: prompt
    });

    const outputs = (interaction as { outputs?: Array<{ text?: string }> }).outputs ?? [];
    const textOutput = outputs
      .map((o) => o.text ?? "")
      .filter(Boolean)
      .join("\n");

    const parsed = extractJsonObject<Omit<DiaryReportResponse, "generatedBy">>(textOutput);
    if (parsed?.estimatedGrade && parsed?.sunnybrookNote && parsed?.clinicalSummary) {
      return {
        estimatedGrade: parsed.estimatedGrade,
        sunnybrookNote: parsed.sunnybrookNote,
        auTrends: Array.isArray(parsed.auTrends) ? parsed.auTrends : [],
        clinicalSummary: parsed.clinicalSummary,
        nextWeekPlan: Array.isArray(parsed.nextWeekPlan) ? parsed.nextWeekPlan : [],
        generatedBy: MANAGED_AGENT_MODEL
      };
    }
  } catch (error) {
    console.warn("[symmetra-gemini] managed agent diary-report fallback:", error);
  }

  // 2. Fall back to gemini-4-hydrogen -> gemini-3.8-flash
  const fallbackModels = [CLINICAL_PRIMARY_MODEL, CLINICAL_FALLBACK_MODEL];
  for (let i = 0; i < fallbackModels.length; i += 1) {
    const model = fallbackModels[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.25
        }
      });

      const parsed = extractJsonObject<Omit<DiaryReportResponse, "generatedBy">>(response.text ?? "");
      if (parsed?.estimatedGrade && parsed?.sunnybrookNote && parsed?.clinicalSummary) {
        return {
          estimatedGrade: parsed.estimatedGrade,
          sunnybrookNote: parsed.sunnybrookNote,
          auTrends: Array.isArray(parsed.auTrends) ? parsed.auTrends : [],
          clinicalSummary: parsed.clinicalSummary,
          nextWeekPlan: Array.isArray(parsed.nextWeekPlan) ? parsed.nextWeekPlan : [],
          generatedBy: model
        };
      }
    } catch (error) {
      if (i === 0 && isRateLimitError(error)) {
        console.warn(`[symmetra-gemini] ${model} rate-limited (429), falling back to ${CLINICAL_FALLBACK_MODEL}`);
        continue;
      }
      console.warn(`[symmetra-gemini] diary-report error on ${model}:`, error);
    }
  }

  return buildDeterministicDiaryReport(sessions);
}
