import type { FastifyInstance } from 'fastify';
import { randomInt } from 'node:crypto';
import {
  creerUtilisateurSchema,
  idParamSchema,
  modifierUtilisateurSchema,
  reinitialiserMotDePasseSchema,
  type Role,
} from '@scolango/domain';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { hashPassword } from '../lib/crypto.js';
import { parseOrThrow } from '../lib/validation.js';

const ALPHABET_MOT_DE_PASSE = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function genererMotDePasse(longueur = 12): string {
  let resultat = '';
  for (let i = 0; i < longueur; i++) {
    resultat += ALPHABET_MOT_DE_PASSE[randomInt(ALPHABET_MOT_DE_PASSE.length)];
  }
  return resultat;
}

const SELECT_UTILISATEUR = {
  id: true,
  email: true,
  nom: true,
  prenom: true,
  role: true,
  telephone: true,
  specialite: true,
  actif: true,
  dernierAccesLe: true,
  createdAt: true,
} as const;

export async function utilisateursRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('utilisateurs.lire')] }, async (request) => {
    const auth = request.authUser!;
    const utilisateurs = await app.prisma.utilisateur.findMany({
      where: { ecoleId: auth.ecoleId },
      orderBy: [{ role: 'asc' }, { nom: 'asc' }, { prenom: 'asc' }],
      select: SELECT_UTILISATEUR,
    });
    return { data: utilisateurs };
  });

  app.post('/', { preHandler: [app.requirePermission('utilisateurs.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerUtilisateurSchema, request.body);

    const existant = await app.prisma.utilisateur.findUnique({
      where: { ecoleId_email: { ecoleId: auth.ecoleId, email: input.email } },
      select: { id: true },
    });
    if (existant) {
      throw new AppError(409, 'EMAIL_EXISTANT', 'Un compte utilise déjà cette adresse e-mail.');
    }

    const motDePasse = input.motDePasse ?? genererMotDePasse();
    const cree = await app.prisma.utilisateur.create({
      data: {
        ecoleId: auth.ecoleId,
        email: input.email,
        passwordHash: await hashPassword(motDePasse),
        nom: input.nom,
        prenom: input.prenom,
        role: input.role,
        telephone: input.telephone ?? null,
        specialite: input.specialite ?? null,
      },
      select: SELECT_UTILISATEUR,
    });

    await journaliser(app, {
      action: 'utilisateur.creer',
      entite: 'Utilisateur',
      entiteId: cree.id,
      apres: { email: cree.email, role: cree.role },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send({
      ...cree,
      // Le mot de passe n'est renvoyé qu'une fois, et seulement s'il a été généré.
      motDePasseGenere: input.motDePasse ? null : motDePasse,
    });
  });

  app.patch('/:id', { preHandler: [app.requirePermission('utilisateurs.gerer')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierUtilisateurSchema, request.body);

    const cible = await app.prisma.utilisateur.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, email: true, role: true, actif: true },
    });
    if (!cible) throw notFound('Utilisateur introuvable.');

    if (cible.id === auth.id) {
      if (input.actif === false) {
        throw badRequest('IMPOSSIBLE_SOI_MEME', 'Vous ne pouvez pas désactiver votre propre compte.');
      }
      if (input.role && input.role !== cible.role) {
        throw badRequest('IMPOSSIBLE_SOI_MEME', 'Vous ne pouvez pas modifier votre propre rôle.');
      }
    }

    const estAdmin = (role: string) => role === 'admin' || role === 'superadmin';
    const etaitAdminActif = cible.actif && estAdmin(cible.role);
    const devientNonAdminOuInactif =
      input.actif === false || (input.role !== undefined && !estAdmin(input.role));
    if (etaitAdminActif && devientNonAdminOuInactif) {
      const autres = await app.prisma.utilisateur.count({
        where: {
          ecoleId: auth.ecoleId,
          id: { not: cible.id },
          actif: true,
          role: { in: ['admin', 'superadmin'] },
        },
      });
      if (autres === 0) {
        throw new AppError(
          409,
          'DERNIER_ADMIN',
          'Impossible : il doit rester au moins un administrateur actif.',
        );
      }
    }

    if (input.email && input.email !== cible.email) {
      const doublon = await app.prisma.utilisateur.findUnique({
        where: { ecoleId_email: { ecoleId: auth.ecoleId, email: input.email } },
        select: { id: true },
      });
      if (doublon) {
        throw new AppError(409, 'EMAIL_EXISTANT', 'Un compte utilise déjà cette adresse e-mail.');
      }
    }

    const donnees: {
      email?: string;
      nom?: string;
      prenom?: string;
      role?: Role;
      telephone?: string | null;
      specialite?: string | null;
      actif?: boolean;
    } = {};
    if (input.email !== undefined) donnees.email = input.email;
    if (input.nom !== undefined) donnees.nom = input.nom;
    if (input.prenom !== undefined) donnees.prenom = input.prenom;
    if (input.role !== undefined) donnees.role = input.role;
    if (input.telephone !== undefined) donnees.telephone = input.telephone;
    if (input.specialite !== undefined) donnees.specialite = input.specialite;
    if (input.actif !== undefined) donnees.actif = input.actif;

    const maj = await app.prisma.utilisateur.update({
      where: { id },
      data: donnees,
      select: SELECT_UTILISATEUR,
    });

    // Un compte désactivé perd immédiatement ses sessions.
    if (input.actif === false) {
      await app.prisma.refreshToken.updateMany({
        where: { utilisateurId: id, revoqueLe: null },
        data: { revoqueLe: new Date() },
      });
    }

    await journaliser(app, {
      action: 'utilisateur.modifier',
      entite: 'Utilisateur',
      entiteId: id,
      avant: { email: cible.email, role: cible.role, actif: cible.actif },
      apres: { email: maj.email, role: maj.role, actif: maj.actif },
      utilisateur: auth,
      ip: request.ip,
    });

    return maj;
  });

  app.post(
    '/:id/reinitialiser-mot-de-passe',
    { preHandler: [app.requirePermission('utilisateurs.gerer')] },
    async (request) => {
      const auth = request.authUser!;
      const { id } = parseOrThrow(idParamSchema, request.params);
      const input = parseOrThrow(reinitialiserMotDePasseSchema, request.body ?? {});

      const cible = await app.prisma.utilisateur.findFirst({
        where: { id, ecoleId: auth.ecoleId },
        select: { id: true, email: true },
      });
      if (!cible) throw notFound('Utilisateur introuvable.');

      const motDePasse = input.motDePasse ?? genererMotDePasse();
      const empreinte = await hashPassword(motDePasse);
      await app.prisma.$transaction(async (tx) => {
        await tx.utilisateur.update({
          where: { id },
          data: { passwordHash: empreinte, tentativesEchec: 0, verrouilleJusqua: null },
        });
        await tx.refreshToken.updateMany({
          where: { utilisateurId: id, revoqueLe: null },
          data: { revoqueLe: new Date() },
        });
      });

      await journaliser(app, {
        action: 'utilisateur.reinitialiser',
        entite: 'Utilisateur',
        entiteId: id,
        apres: { email: cible.email },
        utilisateur: auth,
        ip: request.ip,
      });

      return { id, motDePasse };
    },
  );
}
