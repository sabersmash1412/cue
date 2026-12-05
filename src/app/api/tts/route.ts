import { NextRequest, NextResponse } from 'next/server';
import { synthesizeSpeech } from '@/lib/gemini';

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const lang = typeof body.lang === 'string' ? body.lang : 'en';

  if (!text) {
    return NextResponse.json({ error: 'text is required' }, { status: 400 });
  }

  try {
    const result = await synthesizeSpeech(text, lang);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error('[POST /api/tts]', error);
    return NextResponse.json(
      { audioBase64: '', mimeType: 'audio/wav', usedFallback: true },
      { status: 200 }
    );
  }
}
