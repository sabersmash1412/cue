export interface InteractionRecord {
  id: string;
  timestamp: string;
  patientPrompt: string;
  confirmedIntent: string;
  caregiverLanguage: string;
  translatedText: string;
  status: 'confirmed' | 'escalated' | 'corrected';
  nurseNote?: string;
}

export interface PatientProfile {
  id: string;
  name: string;
  age: number;
  condition: string;
  preferredLanguage: string;
  caregiverLanguage: string;
  knownCues: string[];
  recentInteractions: InteractionRecord[];
}

export interface EvidenceSignal {
  modality: 'audio' | 'visual' | 'gesture' | 'context';
  label: string;
  detail: string;
}

export interface IntentCandidate {
  id: string;
  intent: string;
  category: 'hydration' | 'pain' | 'comfort' | 'assistance' | 'other';
  description: string;
  caregiverMessage: string;
  confidenceLabel: 'high' | 'medium' | 'low';
}

export interface DecisionPredicateResult {
  name: string;
  probability: number;
  verdict: 'yes' | 'no' | 'uncertain';
  rationale: string;
}

export interface InferenceResponse {
  sessionId: string;
  routing: 'confirm_single' | 'clarify_top_2' | 'escalate_to_nurse';
  summary: string;
  evidence: EvidenceSignal[];
  candidates: IntentCandidate[];
  decisions: DecisionPredicateResult[];
  usedFallback?: boolean;
}

export interface HandoverSummary {
  sbar: {
    situation: string;
    background: string;
    assessment: string;
    recommendation: string;
  };
  updatedCues: string[];
  generatedBy: string;
}
