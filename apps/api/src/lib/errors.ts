/** Erreurs applicatives normalisées : `{ error: { code, message, details? } }`. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function badRequest(code: string, message: string, details?: unknown): AppError {
  return new AppError(400, code, message, details);
}

export function unauthorized(
  code = 'NON_AUTHENTIFIE',
  message = 'Authentification requise.',
): AppError {
  return new AppError(401, code, message);
}

export function forbidden(message = "Vous n'avez pas la permission d'effectuer cette action."): AppError {
  return new AppError(403, 'ACCES_REFUSE', message);
}

export function notFound(message = 'Ressource introuvable.'): AppError {
  return new AppError(404, 'INTROUVABLE', message);
}

export function conflict(message: string): AppError {
  return new AppError(409, 'CONFLIT', message);
}
