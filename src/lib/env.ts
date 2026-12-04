// Central place for configuration. Secrets are read from environment variables only —
// never hardcode keys in this repo. See docs/SETUP.md for every variable.

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  // Server-only. Used by the job worker and webhooks. Never expose to the browser.
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",

  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  // Carousel slides, image OCR, label taxonomy, seed briefs.
  claudeModel: process.env.CLAUDE_MODEL ?? "claude-opus-5-5",
  // Query parsing and reranking (fast + cheaper).
  claudeFastModel: process.env.CLAUDE_FAST_MODEL ?? "claude-sonnet-5-5",

  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  // Video / audio understanding of user-uploaded media.
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-3.8-flash",
  geminiEmbedModel: process.env.GEMINI_EMBED_MODEL ?? "gemini-embedding-001",
  // Must match the vector(1536) column in the migration.
  embeddingDimensions: Number(process.env.EMBEDDING_DIMENSIONS ?? 1536),

  // Shared secret that lets a scheduler (e.g. Vercel Cron) run the job queue.
  cronSecret: process.env.CRON_SECRET ?? "",
  jobsPerRun: Number(process.env.JOBS_PER_RUN ?? 5),
  jobRunBudgetMs: Number(process.env.JOB_RUN_BUDGET_MS ?? 45_000),

  ingestWebhooksEnabled: process.env.INGEST_WEBHOOKS_ENABLED === "true",
  rerankEnabled: process.env.SEARCH_RERANK_ENABLED !== "false",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
};

export const isSupabaseConfigured = () => Boolean(env.supabaseUrl && env.supabaseAnonKey);
export const isClaudeConfigured = () => Boolean(env.anthropicApiKey);
export const isGeminiConfigured = () => Boolean(env.geminiApiKey);

export const PROMPT_VERSION = "2026-12-04.v1";
