import type { FastifyInstance } from 'fastify';
import { lireParametres, type ParametresEcole } from '@scolango/domain';

/**
 * Paramètres de l'établissement (barèmes, jours de classe, préfixes, notation)
 * avec les valeurs par défaut appliquées aux champs absents ou invalides.
 */
export async function chargerParametresEcole(app: FastifyInstance, ecoleId: string): Promise<ParametresEcole> {
  const ecole = await app.prisma.ecole.findUnique({ where: { id: ecoleId }, select: { parametres: true } });
  return lireParametres(ecole?.parametres ?? null);
}
