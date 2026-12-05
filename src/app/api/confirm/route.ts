import { NextRequest, NextResponse } from 'next/server';
import { translateForCaregiver } from '@/lib/gemini';
import {
  appendInteraction,
  correctInteraction,
  getPatientProfile,
  updatePatientProfile,
} from '@/lib/store';
import { IntentCandidate } from '@/types/cure';

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const statusRaw = body.status;
  const status: 'confirmed' | 'escalated' | 'corrected' =
    statusRaw === 'escalated' || statusRaw === 'corrected' ? statusRaw : 'confirmed';

  const profile = getPatientProfile();
  const caregiverLanguage =
    typeof body.caregiverLanguage === 'string'
      ? body.caregiverLanguage
      : profile.caregiverLanguage;

  const interactionId =
    typeof body.interactionId === 'string' ? body.interactionId : undefined;
  const nurseNote = typeof body.nurseNote === 'string' ? body.nurseNote : undefined;
  const addCue = typeof body.addCue === 'string' ? body.addCue : undefined;
  const candidate =
    body.candidate && typeof body.candidate === 'object'
      ? (body.candidate as Partial<IntentCandidate>)
      : undefined;

  const intentText =
    typeof body.intent === 'string' && body.intent.trim()
      ? body.intent.trim()
      : candidate?.intent || '';

  if (interactionId && status === 'corrected') {
    let translatedText: string | undefined;
    if (intentText) {
      const tr = await translateForCaregiver(intentText, caregiverLanguage);
      translatedText = tr.translatedText;
    }

    const updated = correctInteraction(interactionId, {
      confirmedIntent: intentText || undefined,
      translatedText,
      nurseNote,
      status: 'corrected',
      addCue,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Interaction not found' }, { status: 404 });
    }

    return NextResponse.json(
      {
        interaction: updated,
        profile: getPatientProfile(),
        translatedText: updated.translatedText,
      },
      { status: 200 }
    );
  }

  if (!intentText && !candidate?.caregiverMessage) {
    return NextResponse.json(
      { error: 'intent or candidate is required' },
      { status: 400 }
    );
  }

  const sourceTextForTranslation =
    (typeof body.caregiverMessage === 'string' && body.caregiverMessage.trim()) ||
    intentText ||
    candidate?.caregiverMessage ||
    '';

  let translatedText = sourceTextForTranslation;
  if (
    candidate?.caregiverMessage &&
    caregiverLanguage === profile.caregiverLanguage &&
    !body.intent
  ) {
    translatedText = candidate.caregiverMessage;
  } else {
    const tr = await translateForCaregiver(sourceTextForTranslation, caregiverLanguage);
    translatedText = tr.translatedText;
  }

  if (addCue) {
    updatePatientProfile({ addCue });
  }

  const patientPrompt =
    typeof body.patientPrompt === 'string' && body.patientPrompt.trim()
      ? body.patientPrompt.trim()
      : 'Multimodal bedside capture';

  const interaction = appendInteraction({
    patientPrompt,
    confirmedIntent: intentText || sourceTextForTranslation,
    caregiverLanguage,
    translatedText,
    status,
    nurseNote,
  });

  return NextResponse.json(
    {
      interaction,
      profile: getPatientProfile(),
      translatedText,
    },
    { status: 200 }
  );
}
