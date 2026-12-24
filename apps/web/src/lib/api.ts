import type { AuthUser } from './types';

/**
 * Client HTTP unique du front.
 *
 * - Le jeton d'accès reste en mémoire (jamais dans localStorage).
 * - La session persistante est portée par un cookie httpOnly `scolango_rt`.
 * - Sur une 401, une seule tentative de renouvellement est faite (single-flight)
 *   puis la requête est rejouée une fois.
 */

let accessToken: string | null = null;
let refreshEnCours: Promise<AuthUser | null> | null = null;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function definirJeton(jeton: string | null): void {
  accessToken = jeton;
}

export function jetonCourant(): string | null {
  return accessToken;
}

export async function renouvelerSession(): Promise<AuthUser | null> {
  if (!refreshEnCours) {
    refreshEnCours = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
        if (!res.ok) {
          accessToken = null;
          return null;
        }
        const data = (await res.json()) as { accessToken: string; user: AuthUser };
        accessToken = data.accessToken;
        return data.user;
      } catch {
        accessToken = null;
        return null;
      } finally {
        refreshEnCours = null;
      }
    })();
  }
  return refreshEnCours;
}

export interface OptionsRequete {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  retry?: boolean;
}

export async function apiFetch<T>(chemin: string, options: OptionsRequete = {}): Promise<T> {
  const { method = 'GET', body, auth = true, retry = true } = options;

  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`/api${chemin}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'RESEAU', 'Serveur injoignable. Vérifiez votre connexion.');
  }

  if (res.status === 401 && auth && retry) {
    const utilisateur = await renouvelerSession();
    if (utilisateur) {
      return apiFetch<T>(chemin, { ...options, retry: false });
    }
  }

  if (!res.ok) {
    let code = 'ERREUR';
    let message = `Erreur ${res.status}`;
    let details: unknown;
    try {
      const data = (await res.json()) as {
        error?: { code?: string; message?: string; details?: unknown };
      };
      if (data.error) {
        code = data.error.code ?? code;
        message = data.error.message ?? message;
        details = data.error.details;
      }
    } catch {
      // corps non JSON : on garde le message générique
    }
    throw new ApiError(res.status, code, message, details);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Télécharge un fichier binaire protégé (ex. bulletin PDF) via fetch authentifié,
 * puis déclenche l'enregistrement navigateur.
 *
 * L'endpoint renvoie `Content-Disposition: attachment; filename="..."` : on
 * réutilise ce nom quand il est présent, sinon `nomParDefaut`.
 */
export async function telechargerFichier(chemin: string, nomParDefaut: string): Promise<void> {
  const lancer = async (): Promise<Response> =>
    fetch(`/api${chemin}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      credentials: 'include',
    });

  let res: Response;
  try {
    res = await lancer();
    if (res.status === 401) {
      const utilisateur = await renouvelerSession();
      if (utilisateur) res = await lancer();
    }
  } catch {
    throw new ApiError(0, 'RESEAU', 'Serveur injoignable. Vérifiez votre connexion.');
  }

  if (!res.ok) {
    let code = 'ERREUR';
    let message = `Téléchargement impossible (${res.status}).`;
    try {
      const data = (await res.json()) as { error?: { code?: string; message?: string } };
      if (data.error?.code) code = data.error.code;
      if (data.error?.message) message = data.error.message;
    } catch {
      // corps non JSON
    }
    throw new ApiError(res.status, code, message);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const trouve = /filename="?([^";]+)"?/i.exec(disposition);
  const nom = trouve?.[1] ?? nomParDefaut;

  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  lien.rel = 'noopener';
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
