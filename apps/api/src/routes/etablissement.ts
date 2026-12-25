import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@scolango/db';
import { assetEcoleSchema, lireParametres, modifierEcoleSchema, parametresEcoleSchema } from '@scolango/domain';
import { journaliser } from '../lib/audit.js';
import { badRequest } from '../lib/errors.js';
import { parseOrThrow } from '../lib/validation.js';

const dateIso = (valeur: Date | null): string | null =>
  valeur ? valeur.toISOString().slice(0, 10) : null;

const enDate = (valeur: string | null | undefined): Date | null | undefined => {
  if (valeur === undefined) return undefined;
  if (valeur === null) return null;
  return new Date(`${valeur}T00:00:00.000Z`);
};

const ECOLE_SELECT = {
  id: true,
  nom: true,
  slug: true,
  adresse: true,
  ville: true,
  pays: true,
  devise: true,
  telephone: true,
  email: true,
  dateCartes: true,
  logoPath: true,
  signaturePath: true,
  cachetPath: true,
  parametres: true,
} as const;

const ANNEE_SELECT = {
  id: true,
  libelle: true,
  dateDebut: true,
  dateFin: true,
  active: true,
  clotureeLe: true,
} as const;

function versEcole<T extends { dateCartes: Date | null; parametres: unknown }>(ecole: T) {
  const { parametres, ...reste } = ecole;
  return { ...reste, dateCartes: dateIso(ecole.dateCartes), parametres: lireParametres(parametres) };
}

export async function etablissementRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('etablissement.lire')] }, async (request) => {
    const auth = request.authUser!;
    const [ecole, annees] = await Promise.all([
      app.prisma.ecole.findUniqueOrThrow({ where: { id: auth.ecoleId }, select: ECOLE_SELECT }),
      app.prisma.anneeScolaire.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { dateDebut: 'desc' },
        select: ANNEE_SELECT,
      }),
    ]);
    return { ecole: versEcole(ecole), annees, anneeActive: annees.find((a) => a.active) ?? null };
  });

  // Modification de l'identité de l'établissement (nom, coordonnées, devise, date des cartes)
  app.put('/', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request) => {
    const auth = request.authUser!;
    const input = parseOrThrow(modifierEcoleSchema, request.body);
    const avant = await app.prisma.ecole.findUniqueOrThrow({
      where: { id: auth.ecoleId },
      select: { nom: true, adresse: true, ville: true, pays: true, devise: true, telephone: true, email: true, dateCartes: true },
    });

    const donnees: {
      nom?: string;
      adresse?: string | null;
      ville?: string | null;
      pays?: string;
      devise?: string;
      telephone?: string | null;
      email?: string | null;
      dateCartes?: Date | null;
    } = {};
    if (input.nom !== undefined) donnees.nom = input.nom;
    if (input.adresse !== undefined) donnees.adresse = input.adresse;
    if (input.ville !== undefined) donnees.ville = input.ville;
    if (input.pays !== undefined) donnees.pays = input.pays;
    if (input.devise !== undefined) donnees.devise = input.devise;
    if (input.telephone !== undefined) donnees.telephone = input.telephone;
    if (input.email !== undefined) donnees.email = input.email;
    if (input.dateCartes !== undefined) donnees.dateCartes = enDate(input.dateCartes) ?? null;

    const ecole = await app.prisma.ecole.update({
      where: { id: auth.ecoleId },
      data: donnees,
      select: ECOLE_SELECT,
    });

    await journaliser(app, {
      action: 'ecole.modifier',
      entite: 'Ecole',
      entiteId: auth.ecoleId,
      avant: { ...avant, dateCartes: dateIso(avant.dateCartes) },
      apres: versEcole(ecole),
      utilisateur: auth,
      ip: request.ip,
    });

    return { ecole: versEcole(ecole) };
  });

  // Logo, signature et cachet officiels (images PNG / JPEG en data URL, ≤ 500 Ko)
  app.put(
    '/assets',
    { preHandler: [app.requirePermission('etablissement.gerer')], bodyLimit: 1_500_000 },
    async (request) => {
      const auth = request.authUser!;
      const input = parseOrThrow(assetEcoleSchema, request.body);
      const champ =
        input.type === 'logo' ? 'logoPath' : input.type === 'signature' ? 'signaturePath' : 'cachetPath';
      const avant = await app.prisma.ecole.findUniqueOrThrow({
        where: { id: auth.ecoleId },
        select: { logoPath: true, signaturePath: true, cachetPath: true },
      });
      const donnees =
        input.type === 'logo'
          ? { logoPath: input.dataUrl }
          : input.type === 'signature'
            ? { signaturePath: input.dataUrl }
            : { cachetPath: input.dataUrl };
      const ecole = await app.prisma.ecole.update({
        where: { id: auth.ecoleId },
        data: donnees,
        select: ECOLE_SELECT,
      });
      await journaliser(app, {
        action: `ecole.${input.type}.modifier`,
        entite: 'Ecole',
        entiteId: auth.ecoleId,
        avant: { [input.type]: avant[champ] ? 'présent' : 'absent' },
        apres: { [input.type]: input.dataUrl ? 'présent' : 'supprimé' },
        utilisateur: auth,
        ip: request.ip,
      });
      return { ecole: versEcole(ecole) };
    },
  );

  // Paramètres de l'établissement : barèmes, jours de classe, préfixes, notation
  app.put('/parametres', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request) => {
    const auth = request.authUser!;
    const input = parseOrThrow(parametresEcoleSchema, request.body);
    if (input.affectations.length > 0) {
      const [niveaux, matieres, enseignants] = await Promise.all([
        app.prisma.niveau.findMany({ where: { ecoleId: auth.ecoleId }, select: { id: true } }),
        app.prisma.matiere.findMany({ where: { ecoleId: auth.ecoleId }, select: { id: true } }),
        app.prisma.utilisateur.findMany({ where: { ecoleId: auth.ecoleId, role: 'enseignant' }, select: { id: true } }),
      ]);
      const idsNiveaux = new Set(niveaux.map((n) => n.id));
      const idsMatieres = new Set(matieres.map((m) => m.id));
      const idsEnseignants = new Set(enseignants.map((e) => e.id));
      const invalide = input.affectations.find(
        (a) => !idsNiveaux.has(a.niveauId) || !idsMatieres.has(a.matiereId) || !idsEnseignants.has(a.enseignantId),
      );
      if (invalide) {
        throw badRequest(
          'AFFECTATION_INVALIDE',
          'Chaque affectation doit référencer un niveau, une matière et un enseignant de l’établissement.',
        );
      }
    }
    const avant = await app.prisma.ecole.findUniqueOrThrow({
      where: { id: auth.ecoleId },
      select: { parametres: true },
    });
    const ecole = await app.prisma.ecole.update({
      where: { id: auth.ecoleId },
      data: { parametres: input as unknown as Prisma.InputJsonValue },
      select: ECOLE_SELECT,
    });
    await journaliser(app, {
      action: 'ecole.parametres.modifier',
      entite: 'Ecole',
      entiteId: auth.ecoleId,
      avant: { parametres: lireParametres(avant.parametres) },
      apres: { parametres: input },
      utilisateur: auth,
      ip: request.ip,
    });
    return { ecole: versEcole(ecole) };
  });
}

export async function anneesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('etablissement.lire')] }, async (request) => {
    const auth = request.authUser!;
    const annees = await app.prisma.anneeScolaire.findMany({
      where: { ecoleId: auth.ecoleId },
      orderBy: { dateDebut: 'desc' },
      select: ANNEE_SELECT,
    });
    return { data: annees };
  });
}
