export class IncordError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "IncordError";
  }
}

export class IncordHttpError extends IncordError {
  readonly status: number;
  readonly guide?: string;
  readonly body: unknown;

  constructor(status: number, message: string, options?: { guide?: string; body?: unknown }) {
    super(message);
    this.name = "IncordHttpError";
    this.status = status;
    this.guide = options?.guide;
    this.body = options?.body;
  }
}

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
