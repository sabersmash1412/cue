import { NextRequest, NextResponse } from "next/server";
import { generateDiaryReport, type DiarySessionInput } from "@/src/lib/symmetra-gemini";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { sessions?: unknown };
    if (!Array.isArray(body?.sessions)) {
      return NextResponse.json({ error: "Missing required 'sessions' array." }, { status: 400 });
    }

    const result = await generateDiaryReport(body.sessions as DiarySessionInput[]);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[api/diary-report] error:", error);
    return NextResponse.json({ error: "Failed to generate diary report." }, { status: 500 });
  }
}
