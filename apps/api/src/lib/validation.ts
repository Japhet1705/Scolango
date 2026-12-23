import type { ZodError, ZodType } from 'zod';
import { AppError } from './errors.js';

export interface ChampInvalide {
  path: string | null;
  message: string;
}

export function detailsValidation(error: ZodError): ChampInvalide[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : null,
    message: issue.message,
  }));
}

/** Valide une entrée et lève une AppError 400 `VALIDATION` en cas d'échec. */
export function parseOrThrow<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION', 'Données invalides.', detailsValidation(parsed.error));
  }
  return parsed.data;
}
