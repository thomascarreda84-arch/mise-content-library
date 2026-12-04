import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { ProviderNotConfiguredError, ProviderRateLimitError, ProviderRefusalError } from "@/lib/ai/errors";
import type { Job } from "@/lib/types";
import { HANDLERS, Yield } from "./handlers";

export interface RunReport {
  worker: string;
  claimed: number;
  succeeded: string[];
  yielded: string[];
  failed: { id: string; error: string }[];
  stoppedReason: string | null;
  pausedProviders: string[];
}

export function backoffSeconds(attempt: number) {
  return Math.min(3600, 30 * 2 ** Math.max(0, attempt - 1));
}

/**
 * Run the enrichment queue once. Designed to be called by a cron (every minute or so) or by an
 * admin pressing "Run queue now". Stops early on: time budget, a provider rate limit, or an
 * empty queue. Every job saves checkpoints so a stop never loses finished work.
 */
export async function runQueue(maxJobs = env.jobsPerRun): Promise<RunReport> {
  const db = createServiceClient();
  const worker = `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const started = Date.now();
  const timeLeftMs = () => env.jobRunBudgetMs - (Date.now() - started);
  const report: RunReport = { worker, claimed: 0, succeeded: [], yielded: [], failed: [], stoppedReason: null, pausedProviders: [] };

  const { data: limits } = await db.from("provider_limits").select("provider, paused_until");
  const paused = new Set(
    (limits ?? []).filter((l) => l.paused_until && new Date(l.paused_until) > new Date()).map((l) => l.provider as string),
  );
  report.pausedProviders = [...paused];

  const { data: claimed, error } = await db.rpc("claim_jobs", { p_limit: maxJobs, p_worker: worker });
  if (error) throw error;
  const jobs = (claimed ?? []) as Job[];
  report.claimed = jobs.length;

  const release = async (job: Job, patch: Partial<Job>) => {
    await db.from("jobs").update({ locked_at: null, locked_by: null, ...patch }).eq("id", job.id);
  };

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const handler = HANDLERS[job.kind];

    if (report.stoppedReason || timeLeftMs() < 10_000) {
      report.stoppedReason ??= "time budget reached";
      // Give back the claim without spending an attempt.
      await release(job, { status: "queued", attempts: Math.max(0, job.attempts - 1) });
      continue;
    }
    if (paused.has(handler.provider)) {
      const until = limits?.find((l) => l.provider === handler.provider)?.paused_until;
      await release(job, { status: "queued", attempts: Math.max(0, job.attempts - 1), run_after: until ?? new Date().toISOString() });
      continue;
    }

    try {
      await handler.run({
        db,
        job,
        timeLeftMs,
        saveCheckpoint: async (cp) => {
          job.checkpoint = cp;
          await db.from("jobs").update({ checkpoint: cp }).eq("id", job.id);
        },
      });
      await release(job, { status: "succeeded", finished_at: new Date().toISOString(), last_error: null });
      report.succeeded.push(job.id);
    } catch (e) {
      if (e instanceof Yield) {
        await release(job, {
          status: "queued",
          attempts: Math.max(0, job.attempts - 1),
          run_after: new Date(Date.now() + e.delaySeconds * 1000).toISOString(),
          last_error: e.message,
        });
        report.yielded.push(job.id);
      } else if (e instanceof ProviderRateLimitError) {
        // Rate-limit stop: pause the provider for everyone and end this run.
        const until = new Date(Date.now() + e.retryAfterSeconds * 1000).toISOString();
        await db.from("provider_limits").update({ paused_until: until, reason: e.message, updated_at: new Date().toISOString() }).eq("provider", e.provider);
        await release(job, { status: "queued", attempts: Math.max(0, job.attempts - 1), run_after: until, last_error: e.message });
        paused.add(e.provider);
        report.pausedProviders = [...paused];
        report.stoppedReason = `rate limited by ${e.provider}`;
      } else {
        const msg = e instanceof Error ? e.message : String(e);
        const terminal = e instanceof ProviderNotConfiguredError || e instanceof ProviderRefusalError || job.attempts >= job.max_attempts;
        await release(job, terminal
          ? { status: "failed", last_error: msg, finished_at: new Date().toISOString() }
          : { status: "queued", last_error: msg, run_after: new Date(Date.now() + backoffSeconds(job.attempts) * 1000).toISOString() });
        report.failed.push({ id: job.id, error: msg });
      }
    }
  }
  return report;
}
