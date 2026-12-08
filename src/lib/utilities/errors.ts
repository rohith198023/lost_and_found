import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { logger } from "@/lib/logging/logger";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    statusCode = 500,
    code = "INTERNAL_ERROR",
    details?: unknown
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Invalid request", details?: unknown) {
    super(message, 400, "BAD_REQUEST", details);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: unknown) {
    super(message, 422, "VALIDATION_ERROR", details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super(message, 403, "FORBIDDEN");
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, 404, "NOT_FOUND");
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource already exists or conflicts with current state") {
    super(message, 409, "CONFLICT");
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Too many requests. Please try again later.") {
    super(message, 429, "RATE_LIMITED");
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "External service is currently unavailable") {
    super(message, 503, "SERVICE_UNAVAILABLE");
  }
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    correlationId: string;
    details?: unknown;
  };
}

export function handleApiError(
  error: unknown,
  correlationId: string
): NextResponse<ApiErrorBody> {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Input validation failed",
          correlationId,
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 422, headers: { "x-correlation-id": correlationId } }
    );
  }

  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error(error.message, {
        correlationId,
        code: error.code,
        statusCode: error.statusCode,
      });
    }
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          correlationId,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode, headers: { "x-correlation-id": correlationId } }
    );
  }

  const errMsg = error instanceof Error ? error.message : "Unknown error";
  logger.error("Unhandled API exception", {
    correlationId,
    errorName: error instanceof Error ? error.name : typeof error,
    errorMessage: errMsg,
  });

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred. Please try again later.",
        correlationId,
      },
    },
    { status: 500, headers: { "x-correlation-id": correlationId } }
  );
}
