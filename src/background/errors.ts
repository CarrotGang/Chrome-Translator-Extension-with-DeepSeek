export class UserVisibleError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "UserVisibleError";
  }
}

export function normalizeError(error: unknown): { code: string; message: string } {
  if (error instanceof UserVisibleError) {
    return { code: error.code, message: error.message };
  }

  if (error instanceof Error) {
    return { code: "UNKNOWN_ERROR", message: error.message };
  }

  return { code: "UNKNOWN_ERROR", message: "请求失败，请稍后重试。" };
}
