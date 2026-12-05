import { NextRequest, NextResponse } from "next/server";
import { analyzeSessionWithGemini, type AnalyzeSessionRequest } from "@/src/lib/symmetra-gemini";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<AnalyzeSessionRequest>;
    if (!Array.isArray(body?.metrics) || typeof body?.overallSymmetryScore !== "number") {
      return NextResponse.json(
        { error: "Missing required 'metrics' array or 'overallSymmetryScore' number." },
        { status: 400 }
      );
    }

    const result = await analyzeSessionWithGemini({
      frameBase64: typeof body.frameBase64 === "string" ? body.frameBase64 : undefined,
      frameMimeType: typeof body.frameMimeType === "string" ? body.frameMimeType : undefined,
      metrics: body.metrics,
      overallSymmetryScore: body.overallSymmetryScore,
      synkinesisRatio: typeof body.synkinesisRatio === "number" ? body.synkinesisRatio : undefined,
      exerciseName: typeof body.exerciseName === "string" ? body.exerciseName : undefined
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[api/analyze-session] error:", error);
    return NextResponse.json({ error: "Failed to analyze session." }, { status: 500 });
  }
}
