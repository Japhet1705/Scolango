import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { arrondi2, can, enregistrerAppreciationSchema, lireParametres, mention, seuilsMentions } from '@scolango/domain';
import { AppError, badRequest, forbidden, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';
import { construireBulletinsClasse, type EleveBulletin } from '../lib/evaluation.js';
import { genererBulletinsPdf } from '../lib/pdf-bulletin.js';
import { genererListeMoyennesClassePdf, genererMoyennesMatieresPdf } from '../lib/pdf-listes.js';

const queryPeriodeSchema = z.object({
  periodeId: z.string().min(1, 'Période manquante.'),
});

async function personnelPedagogique(request: FastifyRequest): Promise<void> {
  const utilisateur = request.authUser;
  if (!utilisateur) throw forbidden();
  if (!can(utilisateur.role, 'notes.saisir') && !can(utilisateur.role, 'notes.verrouiller')) {
    throw forbidden('Accès réservé au personnel pédagogique.');
  }
}

/** Parent / élève : accès limité à ses propres bulletins (ou ceux de ses enfants). */
async function verifierAccesEleve(
  app: FastifyInstance,
  auth: NonNullable<FastifyRequest['authUser']>,
  eleveId: string,
): Promise<void> {
  if (auth.role !== 'parent' && auth.role !== 'eleve') return;
  const eleve = await app.prisma.eleve.findFirst({
    where: { id: eleveId, ecoleId: auth.ecoleId },
    select: {
      utilisateurId: true,
      tuteurs: { select: { tuteur: { select: { utilisateurId: true } } } },
    },
  });
  const autorise = Boolean(
    eleve &&
      (eleve.utilisateurId === auth.id ||
        eleve.tuteurs.some((lien) => lien.tuteur.utilisateurId === auth.id)),
  );
  if (!autorise) throw forbidden('Accès limité à vos propres bulletins.');
}

interface BulletinEleveComplet {
  bulletin: Awaited<ReturnType<typeof construireBulletinsClasse>>;
  eleve: EleveBulletin;
}

async function chargerBulletinEleve(
  app: FastifyInstance,
  auth: NonNullable<FastifyRequest['authUser']>,
  eleveId: string,
  periodeId: string,
): Promise<BulletinEleveComplet> {
  const periode = await app.prisma.periode.findFirst({
    where: { id: periodeId, ecoleId: auth.ecoleId },
    select: { anneeScolaireId: true },
  });
  if (!periode) throw notFound('Période introuvable.');

  const eleve = await app.prisma.eleve.findFirst({
    where: { id: eleveId, ecoleId: auth.ecoleId },
    select: {
      id: true,
      inscriptions: {
        where: { anneeScolaireId: periode.anneeScolaireId },
        orderBy: { dateEntree: 'desc' },
        take: 1,
        select: { classeId: true },
      },
    },
  });
  if (!eleve) throw notFound('Élève introuvable.');
  const inscription = eleve.inscriptions[0];
  if (!inscription) throw notFound('Cet élève n’a pas d’inscription sur cette année scolaire.');

  const bulletin = await construireBulletinsClasse(app, auth.ecoleId, inscription.classeId, periodeId);
  const cible = bulletin.eleves.find((e) => e.id === eleveId);
  if (!cible) throw notFound('Bulletin indisponible pour cet élève.');
  return { bulletin, eleve: cible };
}

function nomFichier(libelle: string): string {
  return libelle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export async function bulletinsRoutes(app: FastifyInstance): Promise<void> {
  // ─── Espace parent / élève : mes bulletins ─────────────────────────────────
  app.get('/mes', { preHandler: [app.requirePermission('notes.lire')] }, async (request) => {
    const auth = request.authUser!;
    if (auth.role !== 'parent' && auth.role !== 'eleve') {
      throw forbidden('Réservé aux comptes parent et élève.');
    }

    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { ecoleId: auth.ecoleId, active: true },
      select: { id: true, libelle: true },
    });
    if (!annee) return { annee: null, eleves: [], periodes: [] };

    const where =
      auth.role === 'eleve'
        ? { ecoleId: auth.ecoleId, utilisateurId: auth.id }
        : {
            ecoleId: auth.ecoleId,
            tuteurs: { some: { tuteur: { utilisateurId: auth.id } } },
          };
    const [eleves, periodes] = await Promise.all([
      app.prisma.eleve.findMany({
        where,
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
        select: {
          id: true,
          matricule: true,
          nom: true,
          prenom: true,
          inscriptions: {
            where: { anneeScolaireId: annee.id },
            orderBy: { dateEntree: 'desc' },
            take: 1,
            select: { statut: true, classe: { select: { id: true, nom: true } } },
          },
        },
      }),
      app.prisma.periode.findMany({
        where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
        orderBy: { ordre: 'asc' },
        select: {
          id: true,
          nom: true,
          ordre: true,
          dateDebut: true,
          dateFin: true,
          _count: { select: { notes: true } },
        },
      }),
    ]);

    return {
      annee: { id: annee.id, libelle: annee.libelle },
      eleves: eleves.map((e) => ({
        id: e.id,
        matricule: e.matricule,
        nom: e.nom,
        prenom: e.prenom,
        classe: e.inscriptions[0]?.classe ?? null,
        statut: e.inscriptions[0]?.statut ?? null,
      })),
      periodes: periodes.map((p) => ({
        id: p.id,
        nom: p.nom,
        ordre: p.ordre,
        dateDebut: p.dateDebut ? p.dateDebut.toISOString().slice(0, 10) : null,
        dateFin: p.dateFin ? p.dateFin.toISOString().slice(0, 10) : null,
        nbNotes: p._count.notes,
      })),
    };
  });

  // ─── Bulletin d'une classe (JSON + statistiques) ──────────────────────────
  app.get(
    '/classe/:classeId',
    { preHandler: [app.requirePermission('notes.lire'), personnelPedagogique] },
    async (request) => {
      const auth = request.authUser!;
      const { classeId } = parseOrThrow(z.object({ classeId: z.string().min(1) }), request.params);
      const { periodeId } = parseOrThrow(queryPeriodeSchema, request.query);
      return construireBulletinsClasse(app, auth.ecoleId, classeId, periodeId);
    },
  );

  // ─── Tous les bulletins d'une classe en un PDF (un élève par page) ────────
  app.get(
    '/classe/:classeId/pdf',
    { preHandler: [app.requirePermission('notes.lire'), personnelPedagogique] },
    async (request, reply) => {
      const auth = request.authUser!;
      const { classeId } = parseOrThrow(z.object({ classeId: z.string().min(1) }), request.params);
      const { periodeId } = parseOrThrow(queryPeriodeSchema, request.query);
      const bulletin = await construireBulletinsClasse(app, auth.ecoleId, classeId, periodeId);
      if (bulletin.eleves.length === 0) {
        throw badRequest('CLASSE_VIDE', 'Aucun élève inscrit dans cette classe pour cette année.');
      }
      const pdf = await genererBulletinsPdf(bulletin, bulletin.eleves);
      const fichier = `bulletins-${nomFichier(bulletin.classe.nom)}-${nomFichier(bulletin.periode.nom)}.pdf`;
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${fichier}"`)
        .header('Cache-Control', 'no-store')
        .send(pdf);
    },
  );

  // ─── Liste des moyennes d'une classe par période (PDF paysage) ────────────
  app.get(
    '/classe/:classeId/liste-moyennes/pdf',
    { preHandler: [app.requirePermission('notes.lire'), personnelPedagogique] },
    async (request, reply) => {
      const auth = request.authUser!;
      const { classeId } = parseOrThrow(z.object({ classeId: z.string().min(1) }), request.params);
      const classe = await app.prisma.classe.findFirst({
        where: { id: classeId, ecoleId: auth.ecoleId },
        select: { id: true, nom: true, anneeScolaireId: true, anneeScolaire: { select: { libelle: true } } },
      });
      if (!classe) throw notFound('Classe introuvable.');
      const [ecole, periodes] = await Promise.all([
        app.prisma.ecole.findUniqueOrThrow({ where: { id: auth.ecoleId }, select: { nom: true, parametres: true } }),
        app.prisma.periode.findMany({
          where: { ecoleId: auth.ecoleId, anneeScolaireId: classe.anneeScolaireId },
          orderBy: { ordre: 'asc' },
          select: { id: true, nom: true, coefficient: true },
        }),
      ]);
      if (periodes.length === 0) {
        throw badRequest('AUCUNE_PERIODE', 'Aucune période définie pour cette année scolaire.');
      }
      const bulletins: Array<Awaited<ReturnType<typeof construireBulletinsClasse>>> = [];
      for (const periode of periodes) {
        bulletins.push(await construireBulletinsClasse(app, auth.ecoleId, classeId, periode.id));
      }
      const premier = bulletins[0]!;
      const seuils = seuilsMentions(lireParametres(ecole.parametres));
      const eleves = premier.eleves
        .map((e) => {
          const parPeriode = bulletins.map((b) => {
            const trouve = b.eleves.find((x) => x.id === e.id);
            return { periodeId: b.periode.id, moyenne: trouve?.moyenneGenerale ?? null, rang: trouve?.rang ?? null };
          });
          let somme = 0;
          let poids = 0;
          periodes.forEach((periode, index) => {
            const moyenne = parPeriode[index]!.moyenne;
            if (moyenne !== null) {
              somme += moyenne * periode.coefficient;
              poids += periode.coefficient;
            }
          });
          const moyenneAnnuelle = poids > 0 ? arrondi2(somme / poids) : null;
          return {
            id: e.id,
            nom: e.nom,
            prenom: e.prenom,
            matricule: e.matricule,
            periodes: parPeriode,
            moyenneAnnuelle,
            mention: moyenneAnnuelle !== null ? mention(moyenneAnnuelle, seuils) : null,
          };
        })
        .sort(
          (a, b) =>
            (b.moyenneAnnuelle ?? -1) - (a.moyenneAnnuelle ?? -1) ||
            a.nom.localeCompare(b.nom, 'fr') ||
            a.prenom.localeCompare(b.prenom, 'fr'),
        );
      const pdf = await genererListeMoyennesClassePdf({
        ecoleNom: ecole.nom,
        anneeLibelle: classe.anneeScolaire.libelle,
        classeNom: classe.nom,
        effectif: eleves.length,
        periodes: periodes.map((p) => ({ id: p.id, nom: p.nom })),
        eleves,
      });
      const fichier = `liste-moyennes-${nomFichier(classe.nom)}.pdf`;
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${fichier}"`)
        .header('Cache-Control', 'no-store')
        .send(pdf);
    },
  );

  // ─── Moyennes par matière d'une classe pour une période (PDF paysage) ─────
  app.get(
    '/classe/:classeId/moyennes-matieres/pdf',
    { preHandler: [app.requirePermission('notes.lire'), personnelPedagogique] },
    async (request, reply) => {
      const auth = request.authUser!;
      const { classeId } = parseOrThrow(z.object({ classeId: z.string().min(1) }), request.params);
      const { periodeId } = parseOrThrow(queryPeriodeSchema, request.query);
      const bulletin = await construireBulletinsClasse(app, auth.ecoleId, classeId, periodeId);
      if (bulletin.eleves.length === 0) {
        throw badRequest('CLASSE_VIDE', 'Aucun élève inscrit dans cette classe pour cette année.');
      }
      const pdf = await genererMoyennesMatieresPdf({
        ecoleNom: bulletin.ecole.nom,
        anneeLibelle: bulletin.annee.libelle,
        classeNom: bulletin.classe.nom,
        periodeNom: bulletin.periode.nom,
        matieres: bulletin.matieres.map((m) => ({ code: m.code, nom: m.nom, coefficient: m.coefficient })),
        eleves: bulletin.eleves.map((e) => ({
          nom: e.nom,
          prenom: e.prenom,
          matricule: e.matricule,
          moyennes: bulletin.matieres.map(
            (m) => e.matieres.find((x) => x.classeMatiereId === m.classeMatiereId)?.moyenne ?? null,
          ),
          moyenneGenerale: e.moyenneGenerale,
          rang: e.rang,
        })),
      });
      const fichier = `moyennes-matieres-${nomFichier(bulletin.classe.nom)}-${nomFichier(bulletin.periode.nom)}.pdf`;
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${fichier}"`)
        .header('Cache-Control', 'no-store')
        .send(pdf);
    },
  );

  // ─── Courbe de performance d'un élève : moyenne par période vs classe ─────
  app.get('/:eleveId/performance', { preHandler: [app.requirePermission('notes.lire')] }, async (request) => {
    const auth = request.authUser!;
    const { eleveId } = parseOrThrow(z.object({ eleveId: z.string().min(1) }), request.params);
    await verifierAccesEleve(app, auth, eleveId);
    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { ecoleId: auth.ecoleId, active: true },
      select: { id: true, libelle: true },
    });
    if (!annee) throw notFound('Aucune année scolaire active.');
    const eleve = await app.prisma.eleve.findFirst({
      where: { id: eleveId, ecoleId: auth.ecoleId },
      select: {
        id: true,
        nom: true,
        prenom: true,
        matricule: true,
        inscriptions: {
          where: { anneeScolaireId: annee.id },
          orderBy: { dateEntree: 'desc' },
          take: 1,
          select: { classeId: true, classe: { select: { nom: true } } },
        },
      },
    });
    if (!eleve) throw notFound('Élève introuvable.');
    const inscription = eleve.inscriptions[0];
    if (!inscription) throw notFound('Cet élève n’a pas d’inscription sur l’année active.');
    const periodes = await app.prisma.periode.findMany({
      where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
      orderBy: { ordre: 'asc' },
      select: { id: true, nom: true, ordre: true, type: true },
    });
    const points = [];
    for (const periode of periodes) {
      const bulletin = await construireBulletinsClasse(app, auth.ecoleId, inscription.classeId, periode.id);
      const cible = bulletin.eleves.find((e) => e.id === eleveId);
      points.push({
        periodeId: periode.id,
        nom: periode.nom,
        ordre: periode.ordre,
        type: periode.type,
        moyenneEleve: cible?.moyenneGenerale ?? null,
        moyenneClasse: bulletin.statistiques.moyenneClasse,
        rang: cible?.rang ?? null,
        effectif: bulletin.classe.effectif,
        mention: cible?.mention ?? null,
      });
    }
    return {
      eleve: {
        id: eleve.id,
        nom: eleve.nom,
        prenom: eleve.prenom,
        matricule: eleve.matricule,
        classe: inscription.classe.nom,
      },
      annee,
      points,
    };
  });

  // ─── Bulletin d'un élève (JSON) ────────────────────────────────────────────
  app.get('/:eleveId', { preHandler: [app.requirePermission('notes.lire')] }, async (request) => {
    const auth = request.authUser!;
    const { eleveId } = parseOrThrow(z.object({ eleveId: z.string().min(1) }), request.params);
    const { periodeId } = parseOrThrow(queryPeriodeSchema, request.query);
    await verifierAccesEleve(app, auth, eleveId);
    const { bulletin, eleve } = await chargerBulletinEleve(app, auth, eleveId, periodeId);
    return {
      ecole: bulletin.ecole,
      annee: bulletin.annee,
      periode: bulletin.periode,
      classe: bulletin.classe,
      matieres: bulletin.matieres,
      statistiques: bulletin.statistiques,
      eleve,
    };
  });

  // ─── Bulletin d'un élève (PDF) ─────────────────────────────────────────────
  app.get('/:eleveId/pdf', { preHandler: [app.requirePermission('notes.lire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const { eleveId } = parseOrThrow(z.object({ eleveId: z.string().min(1) }), request.params);
    const { periodeId } = parseOrThrow(queryPeriodeSchema, request.query);
    await verifierAccesEleve(app, auth, eleveId);
    const { bulletin, eleve } = await chargerBulletinEleve(app, auth, eleveId, periodeId);
    const pdf = await genererBulletinsPdf(bulletin, [eleve]);
    const fichier = `bulletin-${nomFichier(`${eleve.prenom}-${eleve.nom}`)}-${nomFichier(bulletin.periode.nom)}.pdf`;
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="${fichier}"`)
      .header('Cache-Control', 'no-store')
      .send(pdf);
  });

  // ─── Appréciations (matière ou générale) ───────────────────────────────────
  app.put(
    '/:eleveId/appreciations',
    { preHandler: [app.requirePermission('notes.lire'), personnelPedagogique] },
    async (request) => {
    const auth = request.authUser!;
    const { eleveId } = parseOrThrow(z.object({ eleveId: z.string().min(1) }), request.params);
    const input = parseOrThrow(enregistrerAppreciationSchema, request.body);

    const eleve = await app.prisma.eleve.findFirst({
      where: { id: eleveId, ecoleId: auth.ecoleId },
      select: { id: true, nom: true, prenom: true },
    });
    if (!eleve) throw notFound('Élève introuvable.');

    const periode = await app.prisma.periode.findFirst({
      where: { id: input.periodeId, ecoleId: auth.ecoleId },
      select: { id: true, nom: true, verrouillee: true, anneeScolaireId: true },
    });
    if (!periode) throw notFound('Période introuvable.');
    if (periode.verrouillee) {
      throw new AppError(
        409,
        'PERIODE_VERROUILLEE',
        `La période « ${periode.nom} » est verrouillée : les appréciations ne peuvent plus être modifiées.`,
      );
    }

    let classeMatiereId: string | null = null;
    if (input.classeMatiereId) {
      const cm = await app.prisma.classeMatiere.findFirst({
        where: { id: input.classeMatiereId, ecoleId: auth.ecoleId },
        select: { id: true, enseignantId: true, classeId: true, matiere: { select: { nom: true } } },
      });
      if (!cm) throw badRequest('MATIERE_INVALIDE', 'Matière de classe introuvable.');
      const inscription = await app.prisma.inscription.findFirst({
        where: { eleveId, anneeScolaireId: periode.anneeScolaireId },
        orderBy: { dateEntree: 'desc' },
        select: { classeId: true },
      });
      if (!inscription || inscription.classeId !== cm.classeId) {
        throw badRequest('MATIERE_HORS_CLASSE', 'Cette matière n’appartient pas à la classe de l’élève.');
      }
      // Seul l'enseignant de la matière (ou un rôle de pilotage) rédige l'appréciation.
      if (!can(auth.role, 'notes.verrouiller') && cm.enseignantId !== auth.id) {
        throw forbidden('Vous ne pouvez apprécier que les matières dont vous êtes l’enseignant.');
      }
      classeMatiereId = cm.id;
    } else if (!can(auth.role, 'notes.verrouiller')) {
      throw forbidden('L’appréciation générale du conseil est réservée au censeur, au directeur ou à l’administration.');
    }

    const texte = input.texte.trim();
    const existante = await app.prisma.appreciation.findFirst({
      where: { ecoleId: auth.ecoleId, eleveId, periodeId: periode.id, classeMatiereId },
      select: { id: true, texte: true },
    });

    if (texte === '') {
      if (existante) await app.prisma.appreciation.delete({ where: { id: existante.id } });
    } else if (existante) {
      await app.prisma.appreciation.update({ where: { id: existante.id }, data: { texte, auteurId: auth.id } });
    } else {
      await app.prisma.appreciation.create({
        data: {
          ecoleId: auth.ecoleId,
          eleveId,
          periodeId: periode.id,
          classeMatiereId,
          texte,
          auteurId: auth.id,
        },
      });
    }

    await journaliser(app, {
      action: 'appreciation.enregistrer',
      entite: 'Appreciation',
      entiteId: existante?.id ?? null,
      apres: {
        eleve: `${eleve.prenom} ${eleve.nom}`,
        periode: periode.nom,
        matiere: classeMatiereId ? 'matière' : 'générale',
        supprimee: texte === '',
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true, texte };
  });
}
