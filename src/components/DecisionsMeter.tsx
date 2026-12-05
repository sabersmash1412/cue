"use client";

import React from "react";
import {
  ShieldAlert,
  CheckCircle2,
  HelpCircle,
  Activity,
  Sparkles,
} from "lucide-react";
import type { DecisionPredicateResult, InferenceResponse } from "@/types/cure";

interface DecisionsMeterProps {
  decisions: DecisionPredicateResult[];
  routing: InferenceResponse["routing"];
  usedFallback?: boolean;
}

const ROUTING_CONFIG: Record<
  InferenceResponse["routing"],
  {
    label: string;
    description: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  confirm_single: {
    label: "confirm_single",
    description: "High intent clarity — single-tap confirmation",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 ring-1 ring-emerald-600/10",
    icon: CheckCircle2,
  },
  clarify_top_2: {
    label: "clarify_top_2",
    description: "Ambiguous signal — disambiguate top 2 intents",
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 ring-1 ring-amber-600/10",
    icon: HelpCircle,
  },
  escalate_to_nurse: {
    label: "escalate_to_nurse",
    description: "Acute distress / safety threshold triggered",
    badgeClass:
      "bg-rose-50 text-rose-700 border-rose-200 ring-1 ring-rose-600/10",
    icon: ShieldAlert,
  },
};

function getPredicateBarColor(name: string, probability: number): string {
  if (name === "acute_pain_or_distress") {
    if (probability >= 0.6) return "bg-rose-500";
    if (probability >= 0.35) return "bg-amber-500";
    return "bg-slate-400";
  }
  if (name === "object_action_ambiguity") {
    if (probability >= 0.5) return "bg-amber-500";
    return "bg-sky-500";
  }
  if (name === "high_intent_clarity") {
    if (probability >= 0.65) return "bg-emerald-500";
    return "bg-amber-500";
  }
  return probability >= 0.6 ? "bg-indigo-500" : "bg-slate-400";
}

function getVerdictBadgeClass(verdict: DecisionPredicateResult["verdict"]): string {
  switch (verdict) {
    case "yes":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "no":
      return "bg-slate-100 text-slate-700 border-slate-200";
    case "uncertain":
      return "bg-amber-100 text-amber-800 border-amber-200";
  }
}

function formatPredicateName(name: string): string {
  return name.replace(/_/g, " ");
}

export function DecisionsMeter({
  decisions,
  routing,
  usedFallback,
}: DecisionsMeterProps) {
  const routeInfo = ROUTING_CONFIG[routing];
  const RouteIcon = routeInfo.icon;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Decisions API Gating
              </h3>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                gemini-decision-1
              </span>
              {usedFallback && (
                <span
                  title="Deterministic calibrated fallback active"
                  className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 border border-amber-200"
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  Calibrated Fallback
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">{routeInfo.description}</p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold ${routeInfo.badgeClass}`}
        >
          <RouteIcon className="h-3.5 w-3.5" />
          {routeInfo.label}
        </span>
      </div>

      <div className="mt-3 space-y-3">
        {decisions.map((decision) => {
          const clamped = Math.min(0.99, Math.max(0.01, decision.probability));
          const pct = Math.round(clamped * 100);
          const barColor = getPredicateBarColor(decision.name, clamped);

          return (
            <div key={decision.name} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-medium text-slate-800 capitalize truncate">
                    {formatPredicateName(decision.name)}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold uppercase tracking-wide ${getVerdictBadgeClass(
                      decision.verdict
                    )}`}
                  >
                    {decision.verdict}
                  </span>
                </div>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {pct}%{" "}
                  <span className="text-[11px] font-normal text-slate-400">
                    ({clamped.toFixed(2)})
                  </span>
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              {decision.rationale && (
                <p className="text-[11px] leading-relaxed text-slate-500">
                  {decision.rationale}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
