/**
 * Gestion multi-établissements (P6.5 — lot 6, L6.8) : liste des écoles du
 * groupe et création d'un nouvel établissement avec son année scolaire active
 * et son compte administrateur (mot de passe généré, affiché une seule fois).
 * Réservé au rôle `superadmin` (permission `ecoles.gerer`).
 */
import type { FastifyInstance } from 'fastify';
import { randomInt } from 'node:crypto';
import { creerEcoleSchema } from '@scolango/domain';
import { AppError } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { hashPassword } from '../lib/crypto.js';
import { parseOrThrow } from '../lib/validation.js';

const ALPHABET_MOT_DE_PASSE = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function genererMotDePasse(longueur = 12): string {
  let resultat = '';
  for (let i = 0; i < longueur; i += 1) {
    resultat += ALPHABET_MOT_DE_PASSE[randomInt(ALPHABET_MOT_DE_PASSE.length)];
  }
  return resultat;
}

export async function ecolesRoutes(app: FastifyInstance): Promise<void> {
  // Liste des établissements (super administrateur uniquement)
  app.get('/', { preHandler: [app.requirePermission('ecoles.gerer')] }, async () => {
    const ecoles = await app.prisma.ecole.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        nom: true,
        slug: true,
        ville: true,
        pays: true,
        devise: true,
        telephone: true,
        email: true,
        createdAt: true,
        _count: { select: { eleves: true, utilisateurs: true, anneesScolaires: true } },
        anneesScolaires: {
          where: { active: true },
          take: 1,
          select: { id: true, libelle: true, dateDebut: true, dateFin: true },
        },
      },
    });
    return {
      data: ecoles.map(({ _count, anneesScolaires, ...reste }) => ({
        ...reste,
        nbEleves: _count.eleves,
        nbUtilisateurs: _count.utilisateurs,
        nbAnnees: _count.anneesScolaires,
        anneeActive: anneesScolaires[0] ?? null,
      })),
    };
  });

  // Création d'un établissement : école + année active + compte administrateur
  app.post('/', { preHandler: [app.requirePermission('ecoles.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerEcoleSchema, request.body);
    const existante = await app.prisma.ecole.findUnique({ where: { slug: input.slug }, select: { id: true } });
    if (existante) {
      throw new AppError(409, 'SLUG_EXISTANT', `Le code établissement « ${input.slug} » est déjà utilisé.`);
    }

    const motDePasse = genererMotDePasse();
    const passwordHash = await hashPassword(motDePasse);

    const cree = await app.prisma.$transaction(async (tx) => {
      const ecole = await tx.ecole.create({
        data: {
          nom: input.nom,
          slug: input.slug,
          adresse: input.adresse ?? null,
          ville: input.ville ?? null,
          pays: input.pays,
          devise: input.devise,
          telephone: input.telephone ?? null,
          email: input.email ?? null,
        },
        select: { id: true, nom: true, slug: true, ville: true, pays: true, devise: true, email: true },
      });
      const annee = await tx.anneeScolaire.create({
        data: {
          ecoleId: ecole.id,
          libelle: input.annee.libelle,
          dateDebut: new Date(`${input.annee.dateDebut}T00:00:00.000Z`),
          dateFin: new Date(`${input.annee.dateFin}T00:00:00.000Z`),
          active: true,
        },
        select: { id: true, libelle: true },
      });
      const admin = await tx.utilisateur.create({
        data: {
          ecoleId: ecole.id,
          email: input.admin.email,
          passwordHash,
          nom: input.admin.nom,
          prenom: input.admin.prenom,
          role: 'admin',
          actif: true,
        },
        select: { id: true, email: true, nom: true, prenom: true },
      });
      return { ecole, annee, admin };
    });

    await journaliser(app, {
      action: 'ecole.creer',
      entite: 'Ecole',
      entiteId: cree.ecole.id,
      apres: { nom: cree.ecole.nom, slug: cree.ecole.slug, annee: cree.annee.libelle, admin: cree.admin.email },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send({
      ecole: cree.ecole,
      annee: cree.annee,
      admin: { ...cree.admin, motDePasseGenere: motDePasse },
    });
  });
}
