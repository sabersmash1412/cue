import { NextResponse } from 'next/server';
import { generateHandover } from '@/lib/gemini';
import { getPatientProfile } from '@/lib/store';

export async function POST() {
  try {
    const profile = getPatientProfile();
    const handover = await generateHandover(profile, profile.recentInteractions);
    return NextResponse.json(handover, { status: 200 });
  } catch (error) {
    console.error('[POST /api/handover]', error);
    return NextResponse.json({ error: 'Failed to generate handover' }, { status: 500 });
  }
}
