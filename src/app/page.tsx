"use client";

import { useCallback, useEffect, useState } from "react";
import { MODELS } from "@/lib/models";
import type { RunRecord, RunSummary } from "@/lib/db";
import { RunCharts } from "./run-charts";

type ModelResult =
  | { status: "loading" }
  | { status: "done"; record: RunRecord }
  | { status: "error"; error: string };

const DEFAULT_TEMPERATURE = 0.7;
const DEFAULT_MAX_TOKEN = 512;

const formatCost = (cost: number) => `$${cost.toFixed(6)}`;

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [selectedModels, setSelectedModels] = useState<string[]>([MODELS[0].id]);
  const [temperature, setTemperature] = useState(DEFAULT_TEMPERATURE);
  const [maxToken, setMaxToken] = useState(DEFAULT_MAX_TOKEN);

  const [results, setResults] = useState<Record<string, ModelResult>>({});
  const [generating, setGenerating] = useState(false);

  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetch("/api/records", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to load records");
      setRuns(data.runs);
      setHistoryError(null);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Failed to load records");
    }
  }, []);

  useEffect(() => {
    // Fetch once on mount; setState happens after the await, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadRuns();
  }, [loadRuns]);

  const toggleModel = (id: string) => {
    setSelectedModels(current =>
      current.includes(id) ? current.filter(m => m !== id) : [...current, id]
    );
  };

  const generate = async () => {
    if (!prompt.trim() || selectedModels.length === 0 || generating) return;

    const runId = crypto.randomUUID();
    const models = [...selectedModels];
    setGenerating(true);
    setSelectedRunId("");
    setResults(Object.fromEntries(models.map(id => [id, { status: "loading" } as ModelResult])));

    await Promise.all(
      models.map(async modelId => {
        let result: ModelResult;
        try {
          const res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt, modelId, temperature, maxToken, runId }),
          });
          const data = await res.json();
          result = res.ok
            ? { status: "done", record: data as RunRecord }
            : { status: "error", error: data.error ?? `Request failed (${res.status})` };
        } catch (error) {
          result = { status: "error", error: error instanceof Error ? error.message : "Request failed" };
        }
        setResults(current => ({ ...current, [modelId]: result }));
      })
    );

    setGenerating(false);
    await loadRuns();
  };

  // Picking a previous run prefills the form and repopulates the logs.
  const selectRun = (runId: string) => {
    setSelectedRunId(runId);
    const run = runs.find(r => r.runId === runId);
    if (!run) return;

    const [first] = run.records;
    // Claude records store temperature as null; take it from a model that used it.
    const usedTemperature = run.records.find(r => r.temperature !== null)?.temperature;
    setPrompt(first.prompt);
    setTemperature(usedTemperature ?? DEFAULT_TEMPERATURE);
    setMaxToken(first.maxToken);
    setSelectedModels(run.records.map(r => r.modelId));
    setResults(
      Object.fromEntries(run.records.map(record => [record.modelId, { status: "done", record } as ModelResult]))
    );
  };

  const resultEntries = Object.entries(results);
  const doneRecords = resultEntries.flatMap(([, r]) => (r.status === "done" ? [r.record] : []));
  const totalCost = doneRecords.reduce((sum, r) => sum + r.estimatedCost, 0);
  const canGenerate = prompt.trim().length > 0 && selectedModels.length > 0 && !generating;
  const supportsTemperature = (modelId: string) =>
    MODELS.find(m => m.id === modelId)?.supportsTemperature ?? true;
  const ignoredTemperatureModels = selectedModels.filter(id => !supportsTemperature(id));

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 font-sans sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">LLM Playground</h1>

      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
      <section className="flex flex-col gap-5 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Prompt</span>
          <textarea
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) generate();
            }}
            rows={5}
            placeholder="Ask something…"
            className="resize-y rounded-md border border-zinc-300 bg-transparent p-3 dark:border-zinc-700"
          />
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Models</span>
          <div className="flex flex-wrap gap-2">
            {MODELS.map(model => {
              const active = selectedModels.includes(model.id);
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => toggleModel(model.id)}
                  aria-pressed={active}
                  className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-zinc-300 hover:border-zinc-500 dark:border-zinc-700"
                  }`}
                >
                  {model.id}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <label className="flex w-full flex-col gap-2">
            <span className="flex justify-between text-sm font-medium">
              Temperature <span className="font-mono">{temperature.toFixed(1)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={temperature}
              onChange={e => setTemperature(Number(e.target.value))}
            />
            <span className="flex justify-between text-xs text-zinc-500">
              <span>0</span>
              <span>2</span>
            </span>
            {ignoredTemperatureModels.length > 0 && (
              <span className="text-xs text-amber-700 dark:text-amber-400">
                Not applied to {ignoredTemperatureModels.join(", ")}: the model doesn&apos;t support temperature.
              </span>
            )}
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium">Max tokens</span>
            <input
              type="number"
              min={1}
              value={maxToken}
              onChange={e => setMaxToken(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
              className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700"
            />
          </label>
        </div>

        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="font-medium text-zinc-600 dark:text-zinc-400">View previous records</span>
          <select
            value={selectedRunId}
            onChange={e => selectRun(e.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">{runs.length ? "Select a previous prompt…" : "No previous records yet"}</option>
            {runs.map(run => (
              <option key={run.runId} value={run.runId}>
                {run.promptPreview}
                {run.promptPreview.length === 50 ? "…" : ""} · {new Date(run.timeStamp).toLocaleString()}
              </option>
            ))}
          </select>
          {historyError && <span className="text-red-600">{historyError}</span>}
        </label>

        <button
          type="button"
          onClick={generate}
          disabled={!canGenerate}
          className="rounded-md bg-foreground px-4 py-3 font-medium text-background transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          {generating ? "Generating…" : "Generate response"}
        </button>
      </section>

      <div className="flex min-w-0 flex-col gap-6">
      <RunCharts runs={runs} />

      {resultEntries.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Output</h2>
            {doneRecords.length > 0 && (
              <span className="text-sm text-zinc-500">
                Total estimated cost: <span className="font-mono">{formatCost(totalCost)}</span>
              </span>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {resultEntries.map(([modelId, result]) => (
              <article
                key={modelId}
                className="flex min-w-0 flex-col rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
              >
                <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
                  <span className="font-mono text-sm font-medium">{modelId}</span>
                  <span className="text-xs text-zinc-500">
                    {supportsTemperature(modelId)
                      ? result.status === "done" && result.record.temperature !== null
                        ? `temp ${result.record.temperature.toFixed(1)}`
                        : null
                      : "temperature not supported"}
                  </span>
                </header>

                <div className="flex-1 whitespace-pre-wrap break-words px-4 py-3 text-sm">
                  {result.status === "loading" && <span className="animate-pulse text-zinc-500">Waiting for response…</span>}
                  {result.status === "error" && <span className="text-red-600">{result.error}</span>}
                  {result.status === "done" && (result.record.text || <span className="text-zinc-500">(empty response)</span>)}
                </div>

                {result.status === "done" && (
                  <dl className="grid grid-cols-3 gap-2 border-t border-zinc-200 px-4 py-3 text-xs dark:border-zinc-800">
                    <div>
                      <dt className="text-zinc-500">Output tokens</dt>
                      <dd className="font-mono">
                        {result.record.outputTokens}
                        <span className="text-zinc-500"> / {result.record.inputTokens} in</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Estimated cost</dt>
                      <dd className="font-mono">{formatCost(result.record.estimatedCost)}</dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Latency</dt>
                      <dd className="font-mono">{result.record.latencyMs} ms</dd>
                    </div>
                  </dl>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
      </div>
      </div>
    </main>
  );
}
