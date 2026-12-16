import { NextResponse } from "next/server";

export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "PERMISSION_DENIED"
  | "ACCOUNT_INACTIVE"
  | "PASSWORD_CHANGE_REQUIRED"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL_ERROR"
  | "CONFIG_ERROR";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function created<T>(data: T) {
  return ok(data, 201);
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      { status: error.status }
    );
  }

  console.error("[API_ERROR]", error);
  const message =
    error instanceof Error && error.message
      ? error.message
      : "Terjadi kesalahan internal pada server.";

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR" satisfies ApiErrorCode,
        message,
      },
    },
    { status: 500 }
  );
}

export async function readJsonBody<T extends Record<string, unknown>>(
  request: Request
): Promise<T> {
  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Body JSON harus berupa objek.");
    }
    return body as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, "VALIDATION_ERROR", "Format body JSON tidak valid.");
  }
}

export function requireNonEmptyString(value: unknown, fieldLabel: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, "VALIDATION_ERROR", `${fieldLabel} wajib diisi.`);
  }
  return value.trim();
}

export function optionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function requireNonNegativeInt(value: unknown, fieldLabel: string): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(num) || num < 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `${fieldLabel} harus berupa bilangan bulat non-negatif.`
    );
  }
  return num;
}

export function requirePositiveInt(value: unknown, fieldLabel: string): number {
  const num = requireNonNegativeInt(value, fieldLabel);
  if (num <= 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `${fieldLabel} harus lebih besar dari 0.`
    );
  }
  return num;
}
