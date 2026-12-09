export class IncordError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "IncordError";
  }
}

export interface HttpErrorOptions {
  guide?: string;
  body?: unknown;
  requestId?: string;
  retryAfterSecs?: number;
}

export class IncordHttpError extends IncordError {
  readonly status: number;
  readonly guide?: string;
  readonly body: unknown;
  readonly requestId?: string;
  readonly retryAfterSecs?: number;

  constructor(status: number, message: string, options?: HttpErrorOptions) {
    super(message);
    this.name = "IncordHttpError";
    this.status = status;
    this.guide = options?.guide;
    this.body = options?.body;
    this.requestId = options?.requestId;
    this.retryAfterSecs = options?.retryAfterSecs;
  }
}

/** 401 / 403 — invalid, expired, or missing API key / Bearer token. */
export class IncordAuthenticationError extends IncordHttpError {
  constructor(status: number, message: string, options?: HttpErrorOptions) {
    super(status, message, options);
    this.name = "IncordAuthenticationError";
  }
}

/** 400 / 422 — malformed request body or unsupported parameter. */
export class IncordValidationError extends IncordHttpError {
  constructor(status: number, message: string, options?: HttpErrorOptions) {
    super(status, message, options);
    this.name = "IncordValidationError";
  }
}

/** 404 — requested resource, project, or tool does not exist. */
export class IncordNotFoundError extends IncordHttpError {
  constructor(message: string, options?: HttpErrorOptions) {
    super(404, message, options);
    this.name = "IncordNotFoundError";
  }
}

/** 429 — tenant or endpoint rate limit reached (check `retryAfterSecs`). */
export class IncordRateLimitError extends IncordHttpError {
  constructor(message: string, options?: HttpErrorOptions) {
    super(429, message, options);
    this.name = "IncordRateLimitError";
  }
}

/** 5xx — transient engine or upstream gateway failure. */
export class IncordServerError extends IncordHttpError {
  constructor(status: number, message: string, options?: HttpErrorOptions) {
    super(status, message, options);
    this.name = "IncordServerError";
  }
}

/** Raised when resolving, verifying, or executing a prebuilt Incord binary fails. */
export class IncordBinaryError extends IncordError {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;

  constructor(
    message: string,
    options?: { exitCode?: number | null; stdout?: string; stderr?: string; cause?: unknown },
  ) {
    super(message, { cause: options?.cause });
    this.name = "IncordBinaryError";
    this.exitCode = options?.exitCode ?? null;
    this.stdout = options?.stdout ?? "";
    this.stderr = options?.stderr ?? "";
  }
}

export function httpErrorForStatus(
  status: number,
  message: string,
  options?: HttpErrorOptions,
): IncordHttpError {
  if (status === 401 || status === 403) {
    return new IncordAuthenticationError(status, message, options);
  }
  if (status === 404) {
    return new IncordNotFoundError(message, options);
  }
  if (status === 429) {
    return new IncordRateLimitError(message, options);
  }
  if (status === 400 || status === 422) {
    return new IncordValidationError(status, message, options);
  }
  if (status >= 500) {
    return new IncordServerError(status, message, options);
  }
  return new IncordHttpError(status, message, options);
}
