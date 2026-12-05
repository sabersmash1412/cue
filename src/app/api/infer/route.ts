import { NextRequest, NextResponse } from 'next/server';
import { inferMultimodalIntent } from '@/lib/gemini';
import { getPatientProfile } from '@/lib/store';

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : undefined;
  const audioMimeType = typeof body.audioMimeType === 'string' ? body.audioMimeType : undefined;
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined;
  const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType : undefined;
  const textHint = typeof body.textHint === 'string' ? body.textHint : undefined;
  const scenarioId = typeof body.scenarioId === 'string' ? body.scenarioId : undefined;

  if (!audioBase64 && !imageBase64 && !textHint && !scenarioId) {
    return NextResponse.json(
      { error: 'Provide at least one of audioBase64, imageBase64, textHint, or scenarioId' },
      { status: 400 }
    );
  }

  try {
    const profile = getPatientProfile();
    const caregiverLanguage =
      typeof body.caregiverLanguage === 'string'
        ? body.caregiverLanguage
        : profile.caregiverLanguage;

    const result = await inferMultimodalIntent({
      audioBase64,
      audioMimeType,
      imageBase64,
      imageMimeType,
      textHint,
      scenarioId,
      caregiverLanguage,
      profile,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error('[POST /api/infer]', error);
    return NextResponse.json({ error: 'Inference failed' }, { status: 500 });
  }
}
