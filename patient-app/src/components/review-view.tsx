"use client";

import { Loader2, RotateCcw, Save, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CaptureResult } from "@/src/components/capture-view";

type SessionAnalysis = {
  feedback: string;
  synkinesisRisk: "low" | "moderate" | "high";
  nextMicroExercise: string;
  encouragement: string;
  usedFallback?: boolean;
};

export function ReviewView({
  result,
  videoStorageEnabled,
  isSaving,
  onRetake,
  onSave
}: {
  result: CaptureResult;
  videoStorageEnabled: boolean;
  isSaving: boolean;
  onRetake: () => void;
  onSave: () => void;
}) {
  const [analysis, setAnalysis] = useState<SessionAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const runAnalysis = useCallback(async () => {
    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const response = await fetch("/api/analyze-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          metrics: result.metrics,
          overallSymmetryScore: result.overallSymmetryScore
        })
      });

      if (!response.ok) {
        throw new Error("Could not analyze session.");
      }

      const data = (await response.json()) as SessionAnalysis;
      setAnalysis(data);
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : "Analysis unavailable.");
    } finally {
      setIsAnalyzing(false);
    }
  }, [result.metrics, result.overallSymmetryScore]);

  useEffect(() => {
    void runAnalysis();
  }, [runAnalysis]);

  return (
    <section className="view-stack">
      <div className="review-hero">
        <span>Check-in result</span>
        <strong>{result.overallSymmetryScore}</strong>
        <small>Symmetry score out of 100</small>
      </div>

      <section className="section-block">
        <div className="section-label">Capture quality</div>
        <div className="quality-summary">
          <strong>{result.qualityScore}</strong>
          <span>{videoStorageEnabled ? "Video will sync when saved." : "Video storage is off. Values will be saved."}</span>
        </div>
      </section>

      <section className="section-block coach-card">
        <div className="coach-card-header">
          <div>
            <div className="section-label">Gemini 4 Synkinesis &amp; NMR Coach</div>
          </div>
          <div className="coach-card-actions">
            {analysis && (
              <span className={`risk-badge risk-${analysis.synkinesisRisk}`}>
                {analysis.synkinesisRisk} risk
              </span>
            )}
            <button
              className="button ghost"
              disabled={isAnalyzing}
              type="button"
              onClick={() => void runAnalysis()}
            >
              {isAnalyzing ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {isAnalyzing ? "Analyzing..." : "Analyze with Gemini 4"}
            </button>
          </div>
        </div>

        {isAnalyzing && !analysis && (
          <p className="soft-copy">Evaluating facial symmetry and synkinesis patterns...</p>
        )}

        {analysisError && <p className="soft-copy">{analysisError}</p>}

        {analysis && (
          <div className="coach-card-body">
            <p className="coach-feedback">{analysis.feedback}</p>
            <div className="coach-detail">
              <span>Next micro-exercise</span>
              <strong>{analysis.nextMicroExercise}</strong>
            </div>
            <p className="coach-encouragement">{analysis.encouragement}</p>
          </div>
        )}
      </section>

      <section className="section-block">
        <div className="section-label">Symmetry values</div>
        <div className="metric-list">
          {result.metrics.map((metric) => (
            <article className="metric-card" key={metric.id}>
              <div>
                <span>{metric.au}</span>
                <strong>{metric.label}</strong>
              </div>
              <div>
                <b>{formatSigned(metric.balance)}</b>
                <small>{metric.affectedSide === "balanced" ? "Balanced" : `${metric.affectedSide} dominant`}</small>
              </div>
            </article>
          ))}
        </div>
      </section>

      <div className="action-row sticky">
        <button className="button ghost" type="button" onClick={onRetake}>
          <RotateCcw size={16} />
          Retake
        </button>
        <button className="button primary" disabled={isSaving} type="button" onClick={onSave}>
          <Save size={16} />
          {isSaving ? "Saving..." : "Save"}
        </button>
      </div>
    </section>
  );
}

function formatSigned(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(3)}`;
}
