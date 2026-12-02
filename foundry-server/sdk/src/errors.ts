/**
 * Foundry Shared SDK — Standardized Error Hierarchy
 */

export class FoundrySdkError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "FoundrySdkError";
    this.code = code;
  }
}

export class FoundryApiError extends FoundrySdkError {
  public readonly status: number;
  public readonly serverMessage: string;
  public readonly details?: unknown;

  constructor(status: number, serverMessage: string, details?: unknown) {
    super(`HTTP_${status}`, `API request failed (${status}): ${serverMessage}`);
    this.name = "FoundryApiError";
    this.status = status;
    this.serverMessage = serverMessage;
    this.details = details;
  }
}

export class FoundryNetworkError extends FoundrySdkError {
  public readonly causeError?: unknown;

  constructor(message: string, causeError?: unknown) {
    super("NETWORK_ERROR", message);
    this.name = "FoundryNetworkError";
    this.causeError = causeError;
  }
}

export class FoundryTimeoutError extends FoundrySdkError {
  public readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super("REQUEST_TIMEOUT", `Foundry Education Server request timed out after ${timeoutMs}ms.`);
    this.name = "FoundryTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export class FoundryCancelledError extends FoundrySdkError {
  constructor(message = "Foundry Education Server request was aborted.") {
    super("REQUEST_CANCELLED", message);
    this.name = "FoundryCancelledError";
  }
}

export class FoundryValidationError extends FoundrySdkError {
  public readonly issues: string[];

  constructor(message: string, issues: string[]) {
    super("VALIDATION_ERROR", message);
    this.name = "FoundryValidationError";
    this.issues = issues;
  }
}
