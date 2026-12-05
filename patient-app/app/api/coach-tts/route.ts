import { NextRequest, NextResponse } from "next/server";
import { generateCoachTts, type CoachTtsRequest } from "@/src/lib/symmetra-gemini";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<CoachTtsRequest>;
    if (!body?.text || typeof body.text !== "string") {
      return NextResponse.json({ error: "Missing required 'text' field." }, { status: 400 });
    }

    const result = await generateCoachTts({
      text: body.text,
      style: typeof body.style === "string" ? body.style : undefined
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[api/coach-tts] error:", error);
    return NextResponse.json(
      { audioBase64: null, mimeType: null, usedFallback: true },
      { status: 200 }
    );
  }
}
