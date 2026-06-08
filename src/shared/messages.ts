import type { RuntimeFailure, RuntimeResponse, RuntimeSuccess } from "./types";

export function success<T>(data: T): RuntimeSuccess<T> {
  return { ok: true, data };
}

export function failure(code: string, message: string): RuntimeFailure {
  return {
    ok: false,
    error: {
      code,
      message
    }
  };
}

export function isSuccess<T>(
  response: RuntimeResponse<T> | undefined
): response is RuntimeSuccess<T> {
  return Boolean(response?.ok);
}
