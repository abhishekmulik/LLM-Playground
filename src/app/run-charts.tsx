"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { MODELS } from "@/lib/models";
import type { RunRecord, RunSummary } from "@/lib/db";

// How many of the most recent runs the charts plot.
const MAX_RUNS = 30;

type Point = { runId: string; timeStamp: string; promptPreview: string; byModel: Map<string, RunRecord> };

type Metric = {
  key: "estimatedCost" | "latencyMs" | "outputTokens";
  title: string;
  axis: (v: number) => string;
  value: (v: number) => string;
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-US");
const num = (v: number) => (v >= 10_000 ? compact.format(v) : full.format(v));

const metrics: Metric[] = [
  { key: "estimatedCost", title: "Estimated cost", axis: v => (v === 0 ? "$0" : usd.format(v)), value: v => `$${v.toFixed(6)}` },
  { key: "latencyMs", title: "Latency (ms)", axis: num, value: v => `${full.format(v)} ms` },
  { key: "outputTokens", title: "Output tokens", axis: num, value: v => full.format(v) },
];

// Colour follows the model (its position in MODELS), never its rank in a run.
const seriesColor = (modelId: string) => `var(--series-${MODELS.findIndex(m => m.id === modelId) + 1})`;

function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measure now; don't wait for the observer's first callback.
    setWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const HEIGHT = 200;
const M = { top: 12, right: 16, bottom: 28, left: 64 };

function LineChart({
  metric,
  points,
  hover,
  onHover,
}: {
  metric: Metric;
  points: Point[];
  hover: number | null;
  onHover: (index: number | null) => void;
}) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState(false);
  const n = points.length;
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = HEIGHT - M.top - M.bottom;

  const values = points.flatMap(p => [...p.byModel.values()].map(r => r[metric.key]));
  const ticks = niceTicks(Math.max(0, ...values));
  const top = ticks[ticks.length - 1];

  const x = (i: number) => M.left + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 48))));

  const modelsInData = MODELS.filter(m => points.some(p => p.byModel.has(m.id)));

  const indexAt = (clientX: number, rect: DOMRect) => {
    if (n === 1) return 0;
    const i = Math.round(((clientX - rect.left - M.left) / plotW) * (n - 1));
    return Math.min(n - 1, Math.max(0, i));
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    setActive(true);
    onHover(indexAt(e.clientX, e.currentTarget.getBoundingClientRect()));
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const current = hover ?? n - 1;
    onHover(Math.min(n - 1, Math.max(0, current + (e.key === "ArrowRight" ? 1 : -1))));
  };

  const hovered = hover !== null && hover < n ? points[hover] : null;
  const tipLeft = hover !== null ? x(hover) : 0;
  const tipRight = tipLeft > width * 0.6;

  return (
    <figure className="relative flex min-w-0 flex-col gap-2 rounded-xl border border-[var(--viz-border)] bg-[var(--viz-surface)] p-4">
      <figcaption className="text-sm font-medium text-[var(--viz-text)]">{metric.title}</figcaption>
      <div ref={wrapRef} className="relative">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${metric.title} across the last ${n} runs, one line per model. Use the left and right arrow keys to read values.`}
            tabIndex={0}
            className="block touch-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--series-1)]"
            onPointerMove={onPointerMove}
            onPointerLeave={() => { setActive(false); onHover(null); }}
            onFocus={() => { setActive(true); onHover(n - 1); }}
            onBlur={() => { setActive(false); onHover(null); }}
            onKeyDown={onKeyDown}
          >
            {ticks.map(t => (
              <g key={t}>
                <line x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"} strokeWidth={1} />
                <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--viz-text-2)" className="tabular-nums">
                  {metric.axis(t)}
                </text>
              </g>
            ))}

            {points.map((p, i) =>
              i % labelEvery === 0 || i === n - 1 ? (
                <text key={p.runId} x={x(i)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill="var(--viz-text-2)" className="tabular-nums">
                  #{i + 1}
                </text>
              ) : null
            )}

            {hover !== null && hover < n && (
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + plotH} stroke="var(--viz-axis)" strokeWidth={1} />
            )}

            {modelsInData.map(model => {
              // Break the line where a run didn't include this model.
              let d = "";
              let pen = false;
              points.forEach((p, i) => {
                const r = p.byModel.get(model.id);
                if (!r) { pen = false; return; }
                d += `${pen ? "L" : "M"}${x(i)},${y(r[metric.key])}`;
                pen = true;
              });
              return (
                <g key={model.id}>
                  <path d={d} fill="none" stroke={seriesColor(model.id)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  {points.map((p, i) => {
                    const r = p.byModel.get(model.id);
                    if (!r) return null;
                    const big = i === hover || n <= 12;
                    return (
                      <circle
                        key={p.runId}
                        cx={x(i)}
                        cy={y(r[metric.key])}
                        r={big ? 4 : 2.5}
                        fill={seriesColor(model.id)}
                        stroke="var(--viz-surface)"
                        strokeWidth={2}
                      />
                    );
                  })}
                </g>
              );
            })}
          </svg>
        )}

        {active && hovered && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-56 rounded-lg border border-[var(--viz-border)] bg-[var(--viz-surface)] p-3 text-xs shadow-lg"
            style={tipRight ? { right: width - tipLeft + 12 } : { left: tipLeft + 12 }}
          >
            <div className="text-[var(--viz-text-2)]">
              Run #{hover! + 1} · {new Date(hovered.timeStamp).toLocaleString()}
            </div>
            <div className="mb-2 truncate text-[var(--viz-text-2)]">{hovered.promptPreview}</div>
            {modelsInData.map(model => {
              const r = hovered.byModel.get(model.id);
              return (
                <div key={model.id} className="flex items-center gap-2 py-0.5">
                  <span className="h-0.5 w-3 shrink-0 rounded" style={{ background: seriesColor(model.id) }} />
                  <span className="font-semibold tabular-nums text-[var(--viz-text)]">
                    {r ? metric.value(r[metric.key]) : "—"}
                  </span>
                  <span className="truncate text-[var(--viz-text-2)]">{model.id}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </figure>
  );
}

export function RunCharts({ runs }: { runs: RunSummary[] }) {
  const [hover, setHover] = useState<number | null>(null);

  // runs arrive newest first; plot the most recent MAX_RUNS oldest -> newest.
  const points: Point[] = runs
    .slice(0, MAX_RUNS)
    .reverse()
    .map(run => ({
      runId: run.runId,
      timeStamp: run.timeStamp,
      promptPreview: run.promptPreview,
      byModel: new Map(run.records.map(r => [r.modelId, r])),
    }));

  if (points.length === 0) {
    return (
      <div className="viz-root rounded-xl border border-dashed border-[var(--viz-border)] p-6 text-sm text-[var(--viz-text-2)]">
        Cost, latency and output-token charts appear here after your first run.
      </div>
    );
  }

  const modelsInData = MODELS.filter(m => points.some(p => p.byModel.has(m.id)));

  return (
    <section className="viz-root flex flex-col gap-3" aria-label="Run history charts">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">
          History <span className="text-sm font-normal text-[var(--viz-text-2)]">last {points.length} {points.length === 1 ? "run" : "runs"}</span>
        </h2>
        <ul className="flex flex-wrap gap-4 text-xs text-[var(--viz-text-2)]">
          {modelsInData.map(model => (
            <li key={model.id} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded" style={{ background: seriesColor(model.id) }} />
              {model.id}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {metrics.map(metric => (
          <LineChart key={metric.key} metric={metric} points={points} hover={hover} onHover={setHover} />
        ))}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-[var(--viz-text-2)]">Show as table</summary>
        <div className="mt-2 overflow-x-auto rounded-xl border border-[var(--viz-border)] bg-[var(--viz-surface)]">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="text-[var(--viz-text-2)]">
              <tr>
                <th className="px-3 py-2 font-medium">Run</th>
                <th className="px-3 py-2 font-medium">Prompt</th>
                <th className="px-3 py-2 font-medium">Model</th>
                <th className="px-3 py-2 text-right font-medium">Cost</th>
                <th className="px-3 py-2 text-right font-medium">Latency</th>
                <th className="px-3 py-2 text-right font-medium">Output tokens</th>
              </tr>
            </thead>
            <tbody>
              {points.flatMap((p, i) =>
                MODELS.filter(m => p.byModel.has(m.id)).map(model => {
                  const r = p.byModel.get(model.id)!;
                  return (
                    <tr key={`${p.runId}-${model.id}`} className="border-t border-[var(--viz-grid)]">
                      <td className="px-3 py-1.5">#{i + 1}</td>
                      <td className="max-w-48 truncate px-3 py-1.5">{p.promptPreview}</td>
                      <td className="px-3 py-1.5">{model.id}</td>
                      <td className="px-3 py-1.5 text-right">{metrics[0].value(r.estimatedCost)}</td>
                      <td className="px-3 py-1.5 text-right">{metrics[1].value(r.latencyMs)}</td>
                      <td className="px-3 py-1.5 text-right">{metrics[2].value(r.outputTokens)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
