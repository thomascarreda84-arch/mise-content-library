/** Thrown when a provider rate-limits us. The worker stops the run and pauses that provider. */
export class ProviderRateLimitError extends Error {
  constructor(
    public provider: "anthropic" | "gemini",
    public retryAfterSeconds: number,
    message?: string,
  ) {
    super(message ?? `${provider} rate limited; retry after ${retryAfterSeconds}s`);
    this.name = "ProviderRateLimitError";
  }
}

export class ProviderNotConfiguredError extends Error {
  constructor(public provider: "anthropic" | "gemini") {
    super(`${provider === "anthropic" ? "ANTHROPIC_API_KEY" : "GEMINI_API_KEY"} is not set`);
    this.name = "ProviderNotConfiguredError";
  }
}

/** The model declined. Not retryable with the same input. */
export class ProviderRefusalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderRefusalError";
  }
}
