import type { FastifyInstance } from 'fastify';
import type { Role } from '@scolango/domain';

export interface AuteurAudit {
  id: string;
  nom: string;
  prenom: string;
  role: Role;
  ecoleId: string;
}

export interface EntreeAudit {
  action: string;
  entite: string;
  entiteId?: string | null;
  avant?: unknown;
  apres?: unknown;
  ip?: string | null;
  utilisateur?: AuteurAudit | null;
  ecoleId?: string;
}

/**
 * Écrit une entrée de journal d'audit. N'échoue jamais la requête porteuse :
 * une erreur d'audit est journalisée mais ne casse pas l'action métier.
 */
export async function journaliser(app: FastifyInstance, entree: EntreeAudit): Promise<void> {
  const ecoleId = entree.ecoleId ?? entree.utilisateur?.ecoleId;
  if (!ecoleId) return;

  const data: Record<string, unknown> = {
    ecoleId,
    utilisateurId: entree.utilisateur?.id ?? null,
    utilisateurNom: entree.utilisateur ? `${entree.utilisateur.prenom} ${entree.utilisateur.nom}` : 'Système',
    role: entree.utilisateur?.role ?? null,
    action: entree.action,
    entite: entree.entite,
    entiteId: entree.entiteId ?? null,
    ip: entree.ip ?? null,
  };
  if (entree.avant !== undefined) data.avant = entree.avant as object;
  if (entree.apres !== undefined) data.apres = entree.apres as object;

  try {
    await app.prisma.journalAudit.create({ data: data as never });
  } catch (err) {
    app.log.warn({ err }, 'Échec de l’écriture du journal d’audit');
  }
}
