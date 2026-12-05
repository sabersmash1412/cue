import { NextRequest, NextResponse } from 'next/server';
import { getPatientProfile, updatePatientProfile } from '@/lib/store';

export async function GET() {
  try {
    const profile = getPatientProfile();
    return NextResponse.json({ profile }, { status: 200 });
  } catch (error) {
    console.error('[GET /api/state]', error);
    return NextResponse.json({ error: 'Failed to load state' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const caregiverLanguage =
    typeof body.caregiverLanguage === 'string' ? body.caregiverLanguage : undefined;
  const preferredLanguage =
    typeof body.preferredLanguage === 'string' ? body.preferredLanguage : undefined;
  const addCue = typeof body.addCue === 'string' ? body.addCue : undefined;
  const knownCues = Array.isArray(body.knownCues)
    ? body.knownCues.filter((c): c is string => typeof c === 'string')
    : undefined;

  const profile = updatePatientProfile({
    caregiverLanguage,
    preferredLanguage,
    addCue,
    knownCues,
  });

  return NextResponse.json({ profile }, { status: 200 });
}
