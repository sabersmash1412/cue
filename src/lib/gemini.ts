import { GoogleGenAI, Part } from '@google/genai';
import {
  DecisionPredicateResult,
  EvidenceSignal,
  HandoverSummary,
  InferenceResponse,
  IntentCandidate,
  InteractionRecord,
  PatientProfile,
} from '@/types/cure';

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  ms: 'Malay (Bahasa Melayu)',
  zh: 'Mandarin Chinese (Simplified)',
  ta: 'Tamil',
};

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

function stripDataUrlPrefix(base64OrDataUrl?: string): string | undefined {
  if (!base64OrDataUrl) return undefined;
  const commaIdx = base64OrDataUrl.indexOf(',');
  if (base64OrDataUrl.startsWith('data:') && commaIdx !== -1) {
    return base64OrDataUrl.slice(commaIdx + 1);
  }
  return base64OrDataUrl;
}

function extractJsonObject<T>(rawText: string): T | null {
  try {
    return JSON.parse(rawText) as T;
  } catch {
    const start = rawText.indexOf('{');
    const end = rawText.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(rawText.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export interface InferInput {
  audioBase64?: string;
  audioMimeType?: string;
  imageBase64?: string;
  imageMimeType?: string;
  textHint?: string;
  scenarioId?: string;
  caregiverLanguage: string;
  profile: PatientProfile;
}

interface MultimodalModelOutput {
  summary: string;
  evidence: EvidenceSignal[];
  candidates: IntentCandidate[];
}

function detectScenarioKind(input: InferInput): 'water_clear' | 'water_ambiguous' | 'leg_pain' | 'generic' {
  const hint = `${input.scenarioId ?? ''} ${input.textHint ?? ''}`.toLowerCase();
  if (hint.includes('leg') || hint.includes('pain') || hint.includes('grimace') || hint.includes('hurt')) {
    return 'leg_pain';
  }
  if (hint.includes('ambiguous') || hint.includes('edge') || hint.includes('spill')) {
    return 'water_ambiguous';
  }
  if (hint.includes('water') || hint.includes('wa') || hint.includes('cup') || hint.includes('drink')) {
    return 'water_clear';
  }
  return 'generic';
}

function buildFallbackMultimodal(input: InferInput): MultimodalModelOutput {
  const kind = detectScenarioKind(input);
  const lang = input.caregiverLanguage || input.profile.caregiverLanguage || 'ms';

  if (kind === 'leg_pain') {
    return {
      summary: 'Patient is grimacing and holding her left calf, indicating acute localized pain or cramping.',
      evidence: [
        { modality: 'audio', label: 'Vocalization', detail: 'Strained groan / breath-holding detected' },
        { modality: 'visual', label: 'Facial Expression', detail: 'Brow furrowing and jaw clenching consistent with pain' },
        { modality: 'gesture', label: 'Body Posture', detail: 'Left hand gripping left lower leg / calf' },
        { modality: 'context', label: 'Care Profile', detail: 'Post-stroke patient with known left calf cramp history' },
      ],
      candidates: [
        {
          id: 'cand-pain-1',
          intent: 'My left leg is cramping / hurting right now',
          category: 'pain',
          description: 'Acute pain or muscle cramp in left calf requiring nurse assessment.',
          caregiverMessage: translateFallback('My left leg is hurting right now. Please get the nurse.', lang),
          confidenceLabel: 'high',
        },
        {
          id: 'cand-pain-2',
          intent: 'Please reposition my left leg',
          category: 'comfort',
          description: 'Discomfort from leg position on bed.',
          caregiverMessage: translateFallback('Please help me adjust my leg position.', lang),
          confidenceLabel: 'medium',
        },
        {
          id: 'cand-pain-3',
          intent: 'I need pain relief medication',
          category: 'assistance',
          description: 'Requesting PRN analgesia review by nurse.',
          caregiverMessage: translateFallback('I need help with pain relief.', lang),
          confidenceLabel: 'low',
        },
      ],
    };
  }

  if (kind === 'water_ambiguous') {
    return {
      summary: 'Patient vocalized "wa..." while looking at a cup perched near the edge of the bedside table.',
      evidence: [
        { modality: 'audio', label: 'Partial Phoneme', detail: 'Soft "wa..." syllable captured' },
        { modality: 'visual', label: 'Bedside Scene', detail: 'Water cup positioned close to the table edge' },
        { modality: 'gesture', label: 'Hand Motion', detail: 'Hesitant reach toward table edge' },
        { modality: 'context', label: 'Known Cue', detail: 'Cup near edge may mean "drink water" or "move cup safely"' },
      ],
      candidates: [
        {
          id: 'cand-amb-1',
          intent: 'I want a sip of water',
          category: 'hydration',
          description: 'Patient wants assistance drinking from the bedside cup.',
          caregiverMessage: translateFallback('I would like a sip of water, please.', lang),
          confidenceLabel: 'medium',
        },
        {
          id: 'cand-amb-2',
          intent: 'Move the cup away from the edge so it does not spill',
          category: 'assistance',
          description: 'Patient is worried the cup near the table edge will fall.',
          caregiverMessage: translateFallback('Please move the cup away from the edge so it does not spill.', lang),
          confidenceLabel: 'medium',
        },
        {
          id: 'cand-amb-3',
          intent: 'Clear the bedside table',
          category: 'comfort',
          description: 'Patient wants space on the overbed table.',
          caregiverMessage: translateFallback('Please help tidy the bedside table.', lang),
          confidenceLabel: 'low',
        },
      ],
    };
  }

  // Default / water_clear
  return {
    summary: 'Patient mumbled "wa..." while reaching steadily toward the water cup on the bedside table.',
    evidence: [
      { modality: 'audio', label: 'Partial Phoneme', detail: 'Clear "wa..." onset matching known hydration cue' },
      { modality: 'visual', label: 'Target Object', detail: 'Water cup clearly visible in front of patient' },
      { modality: 'gesture', label: 'Reaching Cue', detail: 'Right hand extending toward cup' },
      { modality: 'context', label: 'Patient History', detail: 'Matches known cue: mumbled "wa..." + reaching = water' },
    ],
    candidates: [
      {
        id: 'cand-wat-1',
        intent: 'I would like a sip of water',
        category: 'hydration',
        description: 'High-clarity request for drinking water.',
        caregiverMessage: translateFallback('I would like a sip of water, please.', lang),
        confidenceLabel: 'high',
      },
      {
        id: 'cand-wat-2',
        intent: 'My mouth feels dry',
        category: 'comfort',
        description: 'Oral comfort / swab request.',
        caregiverMessage: translateFallback('My mouth feels dry, could you help me?', lang),
        confidenceLabel: 'low',
      },
      {
        id: 'cand-wat-3',
        intent: 'Please bring the table closer',
        category: 'assistance',
        description: 'Table positioning request.',
        caregiverMessage: translateFallback('Please bring the bedside table closer.', lang),
        confidenceLabel: 'low',
      },
    ],
  };
}

function buildFallbackDecisions(
  input: InferInput,
  multimodal: MultimodalModelOutput
): DecisionPredicateResult[] {
  const kind = detectScenarioKind(input);
  const topLabel = multimodal.candidates[0]?.category;

  if (kind === 'leg_pain' || topLabel === 'pain') {
    return [
      {
        name: 'acute_pain_or_distress',
        probability: 0.89,
        verdict: 'yes',
        rationale: 'Facial grimace combined with protective holding of left leg indicates acute distress.',
      },
      {
        name: 'object_action_ambiguity',
        probability: 0.18,
        verdict: 'no',
        rationale: 'Distress signal is localized to the left calf with minimal object ambiguity.',
      },
      {
        name: 'high_intent_clarity',
        probability: 0.74,
        verdict: 'yes',
        rationale: 'Pain escalation threshold met; nurse review recommended immediately.',
      },
    ];
  }

  if (kind === 'water_ambiguous') {
    return [
      {
        name: 'acute_pain_or_distress',
        probability: 0.08,
        verdict: 'no',
        rationale: 'No vocalized distress or pain posture observed.',
      },
      {
        name: 'object_action_ambiguity',
        probability: 0.76,
        verdict: 'yes',
        rationale: 'Cup is near the table edge; "wa..." could mean drinking water or preventing a spill.',
      },
      {
        name: 'high_intent_clarity',
        probability: 0.48,
        verdict: 'uncertain',
        rationale: 'Two plausible interpretations require quick 2-card patient confirmation.',
      },
    ];
  }

  return [
    {
      name: 'acute_pain_or_distress',
      probability: 0.05,
      verdict: 'no',
      rationale: 'Calm facial expression and steady reaching gesture; no distress signs.',
    },
    {
      name: 'object_action_ambiguity',
      probability: 0.14,
      verdict: 'no',
      rationale: 'Cup is safely centered and aligns directly with the "wa..." vocalization.',
    },
    {
      name: 'high_intent_clarity',
      probability: 0.91,
      verdict: 'yes',
      rationale: 'Audio, visual, gesture, and patient history converge on hydration request.',
    },
  ];
}

function computeRouting(decisions: DecisionPredicateResult[]): InferenceResponse['routing'] {
  const getProb = (name: string, fallback: number) =>
    decisions.find((d) => d.name === name)?.probability ?? fallback;

  const pain = getProb('acute_pain_or_distress', 0.1);
  const ambiguity = getProb('object_action_ambiguity', 0.3);
  const clarity = getProb('high_intent_clarity', 0.7);

  if (pain >= 0.6) {
    return 'escalate_to_nurse';
  }
  if (ambiguity >= 0.5 || clarity < 0.65) {
    return 'clarify_top_2';
  }
  return 'confirm_single';
}

function toVerdict(prob: number): 'yes' | 'no' | 'uncertain' {
  if (prob >= 0.65) return 'yes';
  if (prob <= 0.35) return 'no';
  return 'uncertain';
}

export async function inferMultimodalIntent(input: InferInput): Promise<InferenceResponse> {
  const sessionId = `sess-${Date.now()}`;
  const client = getClient();
  const audioData = stripDataUrlPrefix(input.audioBase64);
  const imageData = stripDataUrlPrefix(input.imageBase64);

  if (!client) {
    const multimodal = buildFallbackMultimodal(input);
    const decisions = buildFallbackDecisions(input, multimodal);
    return {
      sessionId,
      routing: computeRouting(decisions),
      summary: multimodal.summary,
      evidence: multimodal.evidence,
      candidates: multimodal.candidates,
      decisions,
      usedFallback: true,
    };
  }

  const targetLangName = LANGUAGE_NAMES[input.caregiverLanguage] ?? 'English';
  const promptText = `You are Cure, a clinical multimodal communication assistant for a patient with expressive aphasia.
Patient Profile:
${JSON.stringify(
  {
    name: input.profile.name,
    age: input.profile.age,
    condition: input.profile.condition,
    knownCues: input.profile.knownCues,
  },
  null,
  2
)}

Additional context / text hint: ${input.textHint || input.scenarioId || 'None provided'}
Target caregiver language: ${targetLangName} (${input.caregiverLanguage})

Analyze the provided audio and/or bedside image together with the patient profile.
Return STRICT JSON with this exact schema:
{
  "summary": "1-2 sentence clinical observation of what the patient is trying to communicate",
  "evidence": [
    { "modality": "audio" | "visual" | "gesture" | "context", "label": "short label", "detail": "concise evidence detail" }
  ],
  "candidates": [
    {
      "id": "cand-1",
      "intent": "Short first-person patient intent in English",
      "category": "hydration" | "pain" | "comfort" | "assistance" | "other",
      "description": "Brief clinical explanation",
      "caregiverMessage": "Natural polite message translated into ${targetLangName}",
      "confidenceLabel": "high" | "medium" | "low"
    }
  ]
}
Provide up to 4 evidence items (covering audio, visual, gesture, context where possible) and exactly 3 ranked candidates.`;

  const parts: Part[] = [{ text: promptText }];
  if (audioData) {
    parts.push({
      inlineData: {
        data: audioData,
        mimeType: input.audioMimeType || 'audio/wav',
      },
    });
  }
  if (imageData) {
    parts.push({
      inlineData: {
        data: imageData,
        mimeType: input.imageMimeType || 'image/png',
      },
    });
  }

  const multimodalPromise = (async (): Promise<{ data: MultimodalModelOutput; fallback: boolean }> => {
    try {
      const res = await client.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      });
      const text = res.text ?? '';
      const parsed = extractJsonObject<MultimodalModelOutput>(text);
      if (parsed && Array.isArray(parsed.candidates) && parsed.candidates.length > 0) {
        return { data: parsed, fallback: false };
      }
    } catch (err) {
      console.warn('[Cure] gemini-4-hydrogen inference failed, using fallback:', err);
    }
    return { data: buildFallbackMultimodal(input), fallback: true };
  })();

  const decisionsPromise = (async (): Promise<{
    decisions: DecisionPredicateResult[] | null;
    fallback: boolean;
  }> => {
    try {
      const decisionInput: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mime_type: string }
        | { type: 'audio'; data: string; mime_type: string }
      > = [
        {
          type: 'text',
          text: `Patient: ${input.profile.name} (${input.profile.condition}). Known cues: ${input.profile.knownCues.join('; ')}. Hint: ${input.textHint || input.scenarioId || 'live capture'}.`,
        },
      ];
      if (imageData) {
        decisionInput.push({
          type: 'image',
          data: imageData,
          mime_type: input.imageMimeType || 'image/png',
        });
      }
      if (audioData) {
        decisionInput.push({
          type: 'audio',
          data: audioData,
          mime_type: input.audioMimeType || 'audio/wav',
        });
      }

      const decisionRes = await client.decisions.create({
        model: 'models/gemini-decision-1',
        input: decisionInput,
        questions: {
          acute_pain_or_distress: {
            type: 'noul',
            instructions:
              'Is the patient exhibiting acute pain, physical distress, grimacing, or clutching a body part requiring immediate nurse escalation?',
            criteria: {
              true_description: 'Visible grimace, pain vocalization, or holding painful area.',
              false_description: 'Calm expression or routine non-urgent request.',
            },
          },
          object_action_ambiguity: {
            type: 'noul',
            instructions:
              'Is there significant ambiguity between two or more distinct actions or objects (e.g., drinking water vs. moving a cup near the table edge)?',
            criteria: {
              true_description: 'Multiple plausible interpretations exist for the gesture or scene.',
              false_description: 'Single clear action/object target.',
            },
          },
          high_intent_clarity: {
            type: 'noul',
            instructions:
              'Do the multimodal signals (audio, visual scene, gesture, and patient history) clearly converge on one single primary intent?',
            criteria: {
              true_description: 'Strong alignment across modalities on one clear request.',
              false_description: 'Unclear, partial, or conflicting signals.',
            },
          },
        },
      });

      const answers = decisionRes.answers;
      if (answers) {
        const extractNoul = (key: string, defaultProb: number, rationale: string): DecisionPredicateResult => {
          const ans = answers[key];
          const prob = ans && ans.type === 'noul' ? Number(ans.noul.toFixed(2)) : defaultProb;
          return {
            name: key,
            probability: prob,
            verdict: toVerdict(prob),
            rationale,
          };
        };

        return {
          decisions: [
            extractNoul(
              'acute_pain_or_distress',
              0.1,
              'Calibrated by gemini-decision-1 on multimodal pain & distress cues.'
            ),
            extractNoul(
              'object_action_ambiguity',
              0.25,
              'Calibrated by gemini-decision-1 on scene & action disambiguation.'
            ),
            extractNoul(
              'high_intent_clarity',
              0.75,
              'Calibrated by gemini-decision-1 on cross-modal intent convergence.'
            ),
          ],
          fallback: false,
        };
      }
    } catch (err) {
      console.warn('[Cure] gemini-decision-1 unavailable, using deterministic predicate fallback:', err);
    }
    return { decisions: null, fallback: true };
  })();

  const [mmResult, decResult] = await Promise.all([multimodalPromise, decisionsPromise]);
  const decisions = decResult.decisions ?? buildFallbackDecisions(input, mmResult.data);
  const routing = computeRouting(decisions);

  return {
    sessionId,
    routing,
    summary: mmResult.data.summary,
    evidence: mmResult.data.evidence,
    candidates: mmResult.data.candidates.slice(0, 3),
    decisions,
    usedFallback: mmResult.fallback || decResult.fallback,
  };
}

function translateFallback(text: string, targetLang: string): string {
  if (targetLang === 'en') return text;
  const lower = text.toLowerCase();

  const dict: Record<string, Record<string, string>> = {
    water: {
      ms: 'Saya mahu minum air sedikit, tolong.',
      zh: '我想喝一点水，谢谢。',
      ta: 'எனக்கு கொஞ்சம் தண்ணீர் வேண்டும், தயவுசெய்து.',
    },
    edge: {
      ms: 'Tolong alihkan cawan jauh dari tepi meja supaya tidak tumpah.',
      zh: '请把杯子移离桌边，以免打翻。',
      ta: 'கோப்பை சிந்தாமல் இருக்க மேசையின் ஓரத்திலிருந்து நகர்த்தவும்.',
    },
    hurt: {
      ms: 'Kaki kiri saya sakit sekarang. Tolong panggil jururawat.',
      zh: '我的左腿现在很痛，请叫护士过来。',
      ta: 'என் இடது கால் இப்போது வலிக்கிறது. தயவுசெய்து செவிலியரை அழைக்கவும்.',
    },
    leg: {
      ms: 'Tolong betulkan kedudukan kaki saya.',
      zh: '请帮我调整一下腿的位置。',
      ta: 'என் காலின் நிலையை சரிசெய்ய உதவுங்கள்.',
    },
    pain: {
      ms: 'Saya perlukan bantuan untuk menahan sakit.',
      zh: '我需要止痛帮助。',
      ta: 'வலி நிவாரணத்திற்கு எனக்கு உதவி தேவை.',
    },
    dry: {
      ms: 'Mulut saya rasa kering, boleh bantu saya?',
      zh: '我觉得口干，能帮我一下吗？',
      ta: 'என் வாய் வறண்டு இருக்கிறது, உதவ முடியுமா?',
    },
  };

  for (const [keyword, translations] of Object.entries(dict)) {
    if (lower.includes(keyword) && translations[targetLang]) {
      return translations[targetLang];
    }
  }

  return text;
}

export async function translateForCaregiver(
  text: string,
  targetLang: string
): Promise<{ translatedText: string; usedFallback: boolean }> {
  if (!text.trim() || targetLang === 'en') {
    return { translatedText: text, usedFallback: false };
  }

  const client = getClient();
  if (!client) {
    return { translatedText: translateFallback(text, targetLang), usedFallback: true };
  }

  const langName = LANGUAGE_NAMES[targetLang] ?? targetLang;
  try {
    const res = await client.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Translate the following patient bedside request into natural, polite ${langName} for a caregiver. Return ONLY the translated sentence with no quotes or explanation.\n\nText: ${text}`,
      config: { temperature: 0.1 },
    });
    const out = res.text?.trim();
    if (out) {
      return { translatedText: out, usedFallback: false };
    }
  } catch (err) {
    console.warn('[Cure] translateForCaregiver failed, using fallback:', err);
  }

  return { translatedText: translateFallback(text, targetLang), usedFallback: true };
}

export async function synthesizeSpeech(
  text: string,
  lang: string = 'en'
): Promise<{ audioBase64: string; mimeType: string; usedFallback: boolean }> {
  const client = getClient();
  if (!client || !text.trim()) {
    return { audioBase64: '', mimeType: 'audio/wav', usedFallback: true };
  }

  const langLabel = LANGUAGE_NAMES[lang] ?? 'English';
  try {
    const res = await client.models.generateContent({
      model: 'gemini-3.8-flash-tts',
      contents: `Speak this ${langLabel} bedside message clearly, warmly, and calmly for a caregiver:\n${text}`,
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: 'Aoede',
            },
          },
        },
      },
    });

    const parts = res.candidates?.[0]?.content?.parts ?? [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        return {
          audioBase64: part.inlineData.data,
          mimeType: part.inlineData.mimeType || 'audio/wav',
          usedFallback: false,
        };
      }
    }
  } catch (err) {
    console.warn('[Cure] gemini-3.8-flash-tts failed, returning browser TTS fallback flag:', err);
  }

  return { audioBase64: '', mimeType: 'audio/wav', usedFallback: true };
}

function buildFallbackHandover(
  profile: PatientProfile,
  interactions: InteractionRecord[]
): HandoverSummary {
  const escalatedCount = interactions.filter((i) => i.status === 'escalated').length;
  const latest = interactions[0];

  return {
    sbar: {
      situation: `${profile.name} (${profile.age}yo) had ${interactions.length} communication bridge interactions this shift (${escalatedCount} escalated). Latest: "${latest?.confirmedIntent ?? 'No recent interaction'}" (${latest?.status ?? 'confirmed'}).`,
      background: `${profile.condition}. Primary caregiver language: ${LANGUAGE_NAMES[profile.caregiverLanguage] ?? profile.caregiverLanguage}.`,
      assessment:
        escalatedCount > 0
          ? 'Patient demonstrated acute pain/distress cue requiring timely nursing assessment alongside routine hydration/comfort requests.'
          : 'Patient is communicating effectively via multimodal bedside cues with high confirmation accuracy and no acute distress.',
      recommendation:
        'Continue bedside visual-audio confirmation prompts, keep water cup centered away from table edge, and review any newly corrected cues with incoming shift.',
    },
    updatedCues: profile.knownCues.slice(0, 5),
    generatedBy: 'Deterministic Clinical Fallback',
  };
}

export async function generateHandover(
  profile: PatientProfile,
  interactions: InteractionRecord[]
): Promise<HandoverSummary> {
  const client = getClient();
  if (!client) {
    return buildFallbackHandover(profile, interactions);
  }

  const prompt = `You are a clinical shift handover agent generating a concise SBAR nursing handover from patient bedside communication logs.
Patient Profile: ${JSON.stringify({
    name: profile.name,
    age: profile.age,
    condition: profile.condition,
    caregiverLanguage: profile.caregiverLanguage,
    knownCues: profile.knownCues,
  })}
Recent Interactions: ${JSON.stringify(interactions.slice(0, 10))}

Return STRICT JSON matching this exact shape:
{
  "sbar": {
    "situation": "string",
    "background": "string",
    "assessment": "string",
    "recommendation": "string"
  },
  "updatedCues": ["string"]
}`;

  try {
    const interaction = await client.interactions.create({
      agent: 'antigravity-preview-09-2026',
      input: prompt,
    });
    const outputText = interaction.output_text ?? '';
    const parsed = extractJsonObject<{ sbar: HandoverSummary['sbar']; updatedCues: string[] }>(outputText);
    if (parsed?.sbar?.situation && Array.isArray(parsed.updatedCues)) {
      return {
        sbar: parsed.sbar,
        updatedCues: parsed.updatedCues,
        generatedBy: 'Managed Agent (antigravity-preview-09-2026)',
      };
    }
  } catch (err) {
    console.warn('[Cure] Managed Agent interactions.create failed, falling back to gemini-4-hydrogen:', err);
  }

  try {
    const res = await client.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    });
    const parsed = extractJsonObject<{ sbar: HandoverSummary['sbar']; updatedCues: string[] }>(res.text ?? '');
    if (parsed?.sbar?.situation && Array.isArray(parsed.updatedCues)) {
      return {
        sbar: parsed.sbar,
        updatedCues: parsed.updatedCues,
        generatedBy: 'gemini-4-hydrogen (fallback)',
      };
    }
  } catch (err) {
    console.warn('[Cure] gemini-4-hydrogen handover fallback failed:', err);
  }

  return buildFallbackHandover(profile, interactions);
}
