import { InteractionRecord, PatientProfile } from '@/types/cure';

interface CureStoreState {
  profile: PatientProfile;
}

const initialInteractions: InteractionRecord[] = [
  {
    id: 'int-1001',
    timestamp: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    patientPrompt: 'Mumbled "wa..." while glancing toward bedside table',
    confirmedIntent: 'I would like a sip of water',
    caregiverLanguage: 'ms',
    translatedText: 'Saya mahu minum air sedikit.',
    status: 'confirmed',
    nurseNote: 'Tolerated 60ml thickened water well; upright at 45 degrees.',
  },
  {
    id: 'int-1002',
    timestamp: new Date(Date.now() - 1000 * 60 * 42).toISOString(),
    patientPrompt: 'Tapped left shoulder and frowned softly',
    confirmedIntent: 'Adjust my pillow / left shoulder is uncomfortable',
    caregiverLanguage: 'ms',
    translatedText: 'Tolong betulkan bantal saya, bahu kiri rasa tidak selesa.',
    status: 'corrected',
    nurseNote: 'Initially flagged as pain; patient confirmed positional discomfort only.',
  },
];

const initialProfile: PatientProfile = {
  id: 'pt-tan-meiling',
  name: 'Mdm Tan Mei Ling',
  age: 68,
  condition: 'Post-stroke expressive aphasia (Broca’s), mild right-sided weakness',
  preferredLanguage: 'en',
  caregiverLanguage: 'ms',
  knownCues: [
    'Mumbled "wa..." + reaching toward table usually means water',
    'Cup near table edge often means "move it closer" or "afraid it will spill"',
    'Holding left calf or grimacing indicates acute cramp/pain escalation',
    'Tapping shoulder indicates pillow/repositioning request',
  ],
  recentInteractions: initialInteractions,
};

declare global {
  var __cureStore: CureStoreState | undefined;
}

function getStore(): CureStoreState {
  if (!globalThis.__cureStore) {
    globalThis.__cureStore = {
      profile: structuredClone(initialProfile),
    };
  }
  return globalThis.__cureStore;
}

export function getPatientProfile(): PatientProfile {
  return getStore().profile;
}

export function updatePatientProfile(updates: {
  caregiverLanguage?: string;
  preferredLanguage?: string;
  knownCues?: string[];
  addCue?: string;
}): PatientProfile {
  const store = getStore();
  if (updates.caregiverLanguage) {
    store.profile.caregiverLanguage = updates.caregiverLanguage;
  }
  if (updates.preferredLanguage) {
    store.profile.preferredLanguage = updates.preferredLanguage;
  }
  if (Array.isArray(updates.knownCues)) {
    store.profile.knownCues = updates.knownCues;
  }
  if (updates.addCue && updates.addCue.trim()) {
    const trimmed = updates.addCue.trim();
    if (!store.profile.knownCues.includes(trimmed)) {
      store.profile.knownCues = [trimmed, ...store.profile.knownCues];
    }
  }
  return store.profile;
}

export function appendInteraction(
  record: Omit<InteractionRecord, 'id' | 'timestamp'> & {
    id?: string;
    timestamp?: string;
  }
): InteractionRecord {
  const store = getStore();
  const entry: InteractionRecord = {
    id: record.id ?? `int-${Date.now()}`,
    timestamp: record.timestamp ?? new Date().toISOString(),
    patientPrompt: record.patientPrompt,
    confirmedIntent: record.confirmedIntent,
    caregiverLanguage: record.caregiverLanguage,
    translatedText: record.translatedText,
    status: record.status,
    nurseNote: record.nurseNote,
  };
  store.profile.recentInteractions = [entry, ...store.profile.recentInteractions].slice(0, 20);
  return entry;
}

export function correctInteraction(
  interactionId: string,
  updates: {
    confirmedIntent?: string;
    translatedText?: string;
    nurseNote?: string;
    status?: 'confirmed' | 'escalated' | 'corrected';
    addCue?: string;
  }
): InteractionRecord | null {
  const store = getStore();
  const target = store.profile.recentInteractions.find((item) => item.id === interactionId);
  if (!target) {
    return null;
  }
  if (updates.confirmedIntent !== undefined) {
    target.confirmedIntent = updates.confirmedIntent;
  }
  if (updates.translatedText !== undefined) {
    target.translatedText = updates.translatedText;
  }
  if (updates.nurseNote !== undefined) {
    target.nurseNote = updates.nurseNote;
  }
  target.status = updates.status ?? 'corrected';

  if (updates.addCue && updates.addCue.trim()) {
    updatePatientProfile({ addCue: updates.addCue });
  }
  return target;
}
