"use client";

import { ChartNoAxesColumnIncreasing, FileText, Loader2 } from "lucide-react";
import { useState } from "react";
import { DailySession } from "@/src/lib/storage";
import { ALGORITHM_VERSION, FauMetric } from "@/src/lib/facs";

type ClinicianReport = {
  estimatedGrade: string;
  sunnybrookNote: string;
  auTrends: string[] | string;
  clinicalSummary: string;
  nextWeekPlan: string;
  generatedBy: string;
};

function buildDemoDiarySessions(): DailySession[] {
  const days = [
    { offsetDays: 6, overall: 52, brow: 46, lips: 58, nose: 55, smile: 49, note: "Day 1: Noticeable left brow & smile asymmetry, mild eye strain on wide smile." },
    { offsetDays: 5, overall: 56, brow: 50, lips: 61, nose: 58, smile: 54, note: "Day 2: Started Mirror Therapy 2x/day; softer micro-smiles reduce eye twitch." },
    { offsetDays: 4, overall: 61, brow: 55, lips: 66, nose: 62, smile: 60, note: "Day 3: Better lip seal during AU25; left cheek feels less tight after massage." },
    { offsetDays: 3, overall: 65, brow: 60, lips: 70, nose: 66, smile: 64, note: "Day 4: Slow 20% brow lift holds steady for 3 seconds without synkinesis." },
    { offsetDays: 2, overall: 70, brow: 65, lips: 74, nose: 71, smile: 70, note: "Day 5: Improved AU12 corner lift; minimal involuntary eyelid narrowing." },
    { offsetDays: 1, overall: 74, brow: 70, lips: 78, nose: 75, smile: 73, note: "Day 6: Consistent symmetry across morning and evening mirror sessions." },
    { offsetDays: 0, overall: 79, brow: 75, lips: 82, nose: 80, smile: 79, note: "Day 7: Strong recovery in AU1 & AU12; ready for gentle precision holds." }
  ];

  const now = Date.now();
  return days
    .map((d, idx) => {
      const iso = new Date(now - d.offsetDays * 86400_000).toISOString();
      const metrics: FauMetric[] = [
        { id: "inner_brow_raiser", au: "AU1", label: "Inner brow", shortLabel: "Brow", balance: -((100 - d.brow) / 100) * 0.5, symmetryScore: d.brow, affectedSide: "left" },
        { id: "lips_part", au: "AU25", label: "Lips part", shortLabel: "Lips", balance: -((100 - d.lips) / 100) * 5, symmetryScore: d.lips, affectedSide: "left" },
        { id: "nose_wrinkler", au: "AU9", label: "Nose wrinkle", shortLabel: "Nose", balance: -((100 - d.nose) / 100) * 2, symmetryScore: d.nose, affectedSide: "left" },
        { id: "lip_corner_puller", au: "AU12", label: "Smile balance", shortLabel: "Smile", balance: -((100 - d.smile) / 100) * 1, symmetryScore: d.smile, affectedSide: "left" }
      ];
      return {
        id: `demo-day-${idx + 1}`,
        userId: null,
        dateKey: iso.slice(0, 10),
        createdAt: iso,
        durationMs: 25000,
        overallSymmetryScore: d.overall,
        qualityScore: 92,
        videoBlobId: null,
        videoPath: null,
        algorithmVersion: ALGORITHM_VERSION,
        notes: d.note,
        metrics,
        syncStatus: "local" as const
      };
    })
    .reverse();
}

export function TrendsView({ sessions }: { sessions: DailySession[] }) {
  const [useDemoDiary, setUseDemoDiary] = useState(false);
  const activeSessions = useDemoDiary ? buildDemoDiarySessions() : sessions;
  const points = activeSessions.slice(0, 14).reverse();
  const fauTrends = buildFauTrends(points);
  const [report, setReport] = useState<ClinicianReport | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  async function generateReport() {
    setIsGenerating(true);
    setReportError(null);

    try {
      const response = await fetch("/api/diary-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessions: activeSessions })
      });

      if (!response.ok) {
        throw new Error("Could not generate clinician report.");
      }

      const data = (await response.json()) as ClinicianReport;
      setReport(data);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Report generation failed.");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <section className="view-stack">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Trends</p>
          <h1>Progress over time</h1>
        </div>
        <button
          className="button secondary compact"
          type="button"
          onClick={() => {
            setUseDemoDiary((prev) => !prev);
            setReport(null);
          }}
        >
          {useDemoDiary ? "Use My Sessions" : "Load 7-Day Demo Diary"}
        </button>
      </div>

      <section className="section-block">
        <div className="section-label">Symmetry score</div>
        {points.length ? (
          <TrendChart
            ariaLabel="Daily symmetry score trend"
            points={points.map((session) => ({
              id: session.id,
              score: session.overallSymmetryScore
            }))}
          />
        ) : (
          <div className="empty-state polished">
            <ChartNoAxesColumnIncreasing size={24} />
            <strong>No trend yet</strong>
            <span>Record a check-in or load a sample 7-day recovery diary to test the Managed Agent report.</span>
            <button
              className="button primary compact"
              type="button"
              onClick={() => {
                setUseDemoDiary(true);
                setReport(null);
              }}
            >
              Load 7-Day Demo Diary
            </button>
          </div>
        )}
      </section>

      <section className="section-block">
        <div className="section-label">FAU score trends</div>
        {fauTrends.length ? (
          <div className="fau-trend-list">
            {fauTrends.map((trend) => (
              <article className="fau-trend-card" key={trend.id}>
                <div className="fau-trend-heading">
                  <div>
                    <span>{trend.au}</span>
                    <strong>{trend.label}</strong>
                  </div>
                  <TrendDelta value={trend.delta} />
                </div>
                <TrendChart ariaLabel={`${trend.label} FAU score trend`} compact points={trend.points} />
                <div className="fau-trend-footer">
                  <span>Latest</span>
                  <strong>{trend.latestScore}</strong>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state polished">
            <ChartNoAxesColumnIncreasing size={24} />
            <strong>No FAU trends yet</strong>
            <span>Per-FAU charts appear after your first saved check-in.</span>
          </div>
        )}
      </section>

      <section className="section-block">
        <div className="section-label">Recent averages</div>
        <div className="insight-grid">
          <Summary label="7 day avg" value={averageScore(sessions.slice(0, 7))} />
          <Summary label="Best" value={bestScore(sessions)} />
        </div>
      </section>

      <section className="section-block clinician-report-panel">
        <div className="coach-card-header">
          <div>
            <div className="section-label">Asymmetry Diary Clinician Report (Managed Agent)</div>
          </div>
          {report && <span className="agent-badge">{report.generatedBy}</span>}
        </div>

        <p className="soft-copy">
          Synthesize your saved FACS check-ins into a structured House-Brackmann and Sunnybrook clinical summary.
        </p>

        <div className="action-row">
          <button
            className="button primary full"
            disabled={isGenerating || activeSessions.length === 0}
            type="button"
            onClick={() => void generateReport()}
          >
            {isGenerating ? <Loader2 size={15} className="spin" /> : <FileText size={15} />}
            {isGenerating ? "Generating Clinician Report..." : "Generate Clinician Report"}
          </button>
        </div>

        {activeSessions.length === 0 && (
          <p className="helper-copy">Save a check-in or click Load 7-Day Demo Diary above to generate a clinician report.</p>
        )}

        {reportError && <p className="soft-copy">{reportError}</p>}

        {report && (
          <div className="clinician-report-body">
            <div className="insight-grid">
              <Summary label="Estimated grade (HB)" value={report.estimatedGrade} />
            </div>

            <div className="coach-detail">
              <span>Sunnybrook note</span>
              <p>{report.sunnybrookNote}</p>
            </div>

            <div className="coach-detail">
              <span>AU trends</span>
              {Array.isArray(report.auTrends) ? (
                <ul className="report-trend-list">
                  {report.auTrends.map((item, idx) => {
                    if (typeof item === "string") {
                      return <li key={idx}>{item}</li>;
                    }
                    const obj = item as {
                      au?: string;
                      label?: string;
                      trend?: string;
                      latestScore?: number;
                      delta?: number;
                    };
                    const deltaStr =
                      typeof obj.delta === "number"
                        ? ` (${obj.delta >= 0 ? "+" : ""}${obj.delta}%)`
                        : "";
                    return (
                      <li key={idx}>
                        <strong>{obj.au || "FAU"}</strong>
                        {obj.label ? ` (${obj.label})` : ""}: {obj.trend || "tracked"}
                        {typeof obj.latestScore === "number" ? ` · ${obj.latestScore}%` : ""}
                        {deltaStr}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>{String(report.auTrends)}</p>
              )}
            </div>

            <div className="coach-detail">
              <span>Clinical summary</span>
              <p>{report.clinicalSummary}</p>
            </div>

            <div className="coach-detail">
              <span>Next week plan</span>
              <strong>{report.nextWeekPlan}</strong>
            </div>
          </div>
        )}
      </section>
    </section>
  );
}

type TrendPoint = {
  id: string;
  score: number;
};

type FauTrend = {
  id: string;
  au: string;
  label: string;
  latestScore: number;
  delta: number;
  points: TrendPoint[];
};

function TrendChart({ ariaLabel, compact = false, points }: { ariaLabel: string; compact?: boolean; points: TrendPoint[] }) {
  const width = 360;
  const height = compact ? 92 : 180;
  const padding = compact ? 10 : 18;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;
  const xFor = (index: number) => padding + (chartWidth * index) / Math.max(points.length - 1, 1);
  const yFor = (score: number) => padding + chartHeight - (chartHeight * score) / 100;
  const line = points.map((point, index) => `${xFor(index)},${yFor(point.score)}`).join(" ");

  return (
    <div className={`trend-chart ${compact ? "compact" : ""}`}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel}>
        {!compact && <line className="chart-grid" x1={padding} x2={width - padding} y1={yFor(75)} y2={yFor(75)} />}
        {!compact && <line className="chart-grid" x1={padding} x2={width - padding} y1={yFor(50)} y2={yFor(50)} />}
        <polyline className="chart-line" fill="none" points={line} />
        {points.map((point, index) => (
          <circle className="chart-point" cx={xFor(index)} cy={yFor(point.score)} key={point.id} r={compact ? "3" : "4"} />
        ))}
      </svg>
    </div>
  );
}

function TrendDelta({ value }: { value: number }) {
  const isFlat = value === 0;
  const label = isFlat ? "0" : `${value > 0 ? "+" : ""}${value}`;
  return <span className={`trend-delta ${value > 0 ? "up" : value < 0 ? "down" : ""}`}>{label}</span>;
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-tile">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function averageScore(sessions: DailySession[]) {
  if (!sessions.length) {
    return "--";
  }

  return `${Math.round(sessions.reduce((sum, session) => sum + session.overallSymmetryScore, 0) / sessions.length)}`;
}

function bestScore(sessions: DailySession[]) {
  if (!sessions.length) {
    return "--";
  }

  return `${Math.max(...sessions.map((session) => session.overallSymmetryScore))}`;
}

function buildFauTrends(sessions: DailySession[]): FauTrend[] {
  const trendMap = new Map<string, { metric: FauMetric; points: TrendPoint[] }>();

  sessions.forEach((session) => {
    session.metrics.forEach((metric) => {
      const existing = trendMap.get(metric.id) ?? { metric, points: [] };
      existing.points.push({
        id: `${session.id}-${metric.id}`,
        score: metric.symmetryScore
      });
      trendMap.set(metric.id, existing);
    });
  });

  return Array.from(trendMap.entries()).map(([id, trend]) => {
    const first = trend.points[0]?.score ?? 0;
    const latest = trend.points[trend.points.length - 1]?.score ?? first;

    return {
      id,
      au: trend.metric.au,
      label: trend.metric.label,
      latestScore: latest,
      delta: latest - first,
      points: trend.points
    };
  });
}
