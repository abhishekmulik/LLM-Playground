// supportsTemperature: Claude models reject a non-default `temperature` (400),
// so it is never sent to them and is stored as null in the run log.
export const MODELS = [
  { id: "gpt-4.1-mini", provider: "openai", label: "GPT-4o Mini", inputCostPer1M: 0.15, outputCostPer1M: 0.60, supportsTemperature: true },
  // Haiku 5.5 pricing applies to prompts up to 100K tokens ($0.50 / $2.50 beyond that).
  { id: "claude-haiku-5-5", provider: "anthropic", label: "Claude Haiku 5.5", inputCostPer1M: 0.10, outputCostPer1M: 0.50, supportsTemperature: false },
  { id: "gemini-3.8-flash", provider: "google", label: "Gemini 2.0 Flash", inputCostPer1M: 0.10, outputCostPer1M: 0.40, supportsTemperature: true },
  // ID must match NVIDIA's own catalog (https://integrate.api.nvidia.com/v1/models), not Vercel's.
  { id: "nvidia/nemotron-3.5-lightning-30b-a3b", provider: "nvidia", label: "NVIDIA Nemotron 3.5 Lightning", inputCostPer1M: 0.00, outputCostPer1M: 0.00, supportsTemperature: true },
] as const;

export type ModelConfig = typeof MODELS[number];
