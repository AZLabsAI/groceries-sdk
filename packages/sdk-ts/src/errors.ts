import type { ApiErrorBody, GroceryRecovery, RateLimitInfo } from "./types";

export interface AzLabsErrorOptions {
  status: number;
  code: string;
  rateLimit?: RateLimitInfo;
  details?: Record<string, unknown>;
  cause?: unknown;
}

export class AzLabsError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly rateLimit?: RateLimitInfo;
  public readonly details?: Record<string, unknown>;
  public readonly recovery?: GroceryRecovery;

  constructor(message: string, options: AzLabsErrorOptions) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AzLabsError";
    this.status = options.status;
    this.code = options.code;
    this.rateLimit = options.rateLimit;
    this.details = options.details;
    this.recovery = (options.details as ApiErrorBody | undefined)?.recovery;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AzLabsAuthError extends AzLabsError {
  public readonly requiredPlan?: string;

  constructor(message: string, options: AzLabsErrorOptions & { requiredPlan?: string }) {
    super(message, options);
    this.name = "AzLabsAuthError";
    this.requiredPlan = options.requiredPlan;
  }
}

export class AzLabsRateLimitError extends AzLabsError {
  public readonly retryAfterSeconds: number | null;
  public readonly resetsAt?: string;
  public readonly upgradeUrl?: string;
  public readonly planUrl?: string;

  constructor(
    message: string,
    options: AzLabsErrorOptions & {
      retryAfterSeconds: number | null;
      resetsAt?: string;
      upgradeUrl?: string;
      planUrl?: string;
    },
  ) {
    super(message, options);
    this.name = "AzLabsRateLimitError";
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.resetsAt = options.resetsAt;
    this.upgradeUrl = options.upgradeUrl;
    this.planUrl = options.planUrl;
  }
}

export class AzLabsValidationError extends AzLabsError {
  constructor(message: string, options?: Partial<AzLabsErrorOptions>) {
    super(message, {
      status: options?.status ?? 400,
      code: options?.code ?? "validation_error",
      rateLimit: options?.rateLimit,
      details: options?.details,
      cause: options?.cause,
    });
    this.name = "AzLabsValidationError";
  }
}

export class AzLabsNotFoundError extends AzLabsError {
  constructor(message: string, options?: Partial<AzLabsErrorOptions>) {
    super(message, {
      status: options?.status ?? 404,
      code: options?.code ?? "not_found",
      rateLimit: options?.rateLimit,
      details: options?.details,
      cause: options?.cause,
    });
    this.name = "AzLabsNotFoundError";
  }
}
