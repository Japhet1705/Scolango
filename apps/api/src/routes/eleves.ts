import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@scolango/db';
import {
  analyserImportEleves,
  changerClasseSchema,
  changerStatutInscriptionSchema,
  creerEleveSchema,
  creerInscriptionSchema,
  elevesQuerySchema,
  formatMatricule,
  idParamSchema,
  importElevesSchema,
  inscriptionParamsSchema,
  modifierEleveSchema,
  montantDu,
  montantFacture,
  solde,
  statutSolde,
  totalPaye,
  type CreerEleveInput,
} from '@scolango/domain';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';
import { chargerParametresEcole } from '../lib/parametres.js';

export async function elevesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('eleves.lire')] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(elevesQuerySchema, request.query);

    const anneeActive = await app.prisma.anneeScolaire.findFirst({
      where: { ecoleId: auth.ecoleId, active: true },
      select: { id: true },
    });
    const anneeId = query.anneeScolaireId ?? anneeActive?.id;

    const where: Prisma.EleveWhereInput = { ecoleId: auth.ecoleId };
    if (query.search) {
      const recherche = query.search;
      where.OR = [
        { nom: { contains: recherche, mode: 'insensitive' } },
        { prenom: { contains: recherche, mode: 'insensitive' } },
        { matricule: { contains: recherche, mode: 'insensitive' } },
      ];
    }
    if (anneeId || query.classeId || query.statut) {
      where.inscriptions = {
        some: {
          ...(anneeId ? { anneeScolaireId: anneeId } : {}),
          ...(query.classeId ? { classeId: query.classeId } : {}),
          ...(query.statut ? { statut: query.statut } : {}),
        },
      };
    }

    const [total, eleves] = await Promise.all([
      app.prisma.eleve.count({ where }),
      app.prisma.eleve.findMany({
        where,
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          matricule: true,
          nom: true,
          prenom: true,
          sexe: true,
          dateNaissance: true,
          telephone: true,
          photoPath: true,
          inscriptions: {
            ...(anneeId ? { where: { anneeScolaireId: anneeId } } : {}),
            orderBy: { dateEntree: 'desc' },
            take: 1,
            select: {
              id: true,
              statut: true,
              dateEntree: true,
              classe: { select: { id: true, nom: true } },
              anneeScolaire: { select: { id: true, libelle: true } },
            },
          },
          tuteurs: {
            orderBy: { prioritaire: 'desc' },
            take: 1,
            select: {
              prioritaire: true,
              tuteur: { select: { id: true, nom: true, prenom: true, lien: true, telephone: true } },
            },
          },
        },
      }),
    ]);

    return {
      data: eleves.map((e) => {
        const inscription = e.inscriptions[0] ?? null;
        const tuteur = e.tuteurs[0]?.tuteur ?? null;
        return {
          id: e.id,
          matricule: e.matricule,
          nom: e.nom,
          prenom: e.prenom,
          sexe: e.sexe,
          dateNaissance: e.dateNaissance,
          telephone: e.telephone,
          photoPath: e.photoPath,
          classe: inscription ? { id: inscription.classe.id, nom: inscription.classe.nom } : null,
          statut: inscription?.statut ?? null,
          anneeScolaire: inscription?.anneeScolaire ?? null,
          tuteur,
        };
      }),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
      anneeScolaireId: anneeId ?? null,
    };
  });

  // ─── Inscription d'un nouvel élève ─────────────────────────────────────────
  app.post('/', { preHandler: [app.requirePermission('eleves.ecrire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerEleveSchema, request.body);

    const naissance = new Date(`${input.dateNaissance}T00:00:00.000Z`);
    if (Number.isNaN(naissance.getTime())) {
      throw badRequest('DATE_INVALIDE', 'Date de naissance invalide.');
    }
    if (naissance.getTime() > Date.now()) {
      throw badRequest('DATE_INVALIDE', 'La date de naissance ne peut pas être dans le futur.');
    }

    const [classe, annee] = await Promise.all([
      app.prisma.classe.findFirst({
        where: { id: input.inscription.classeId, ecoleId: auth.ecoleId },
        select: { id: true, anneeScolaireId: true, nom: true },
      }),
      app.prisma.anneeScolaire.findFirst({
        where: { id: input.inscription.anneeScolaireId, ecoleId: auth.ecoleId },
        select: { id: true, dateDebut: true },
      }),
    ]);

    if (!classe) throw badRequest('CLASSE_INVALIDE', 'Classe introuvable.');
    if (!annee) throw badRequest('ANNEE_INVALIDE', 'Année scolaire introuvable.');
    if (classe.anneeScolaireId !== annee.id) {
      throw badRequest('CLASSE_HORS_ANNEE', 'Cette classe n’appartient pas à l’année scolaire choisie.');
    }

    const anneeDebut = annee.dateDebut.getUTCFullYear();
    const cleSequence = `MATRICULE:${anneeDebut}`;
    const parametres = await chargerParametresEcole(app, auth.ecoleId);

    const resultat = await app.prisma.$transaction(async (tx) => {
      const sequence = await tx.sequence.upsert({
        where: { ecoleId_cle: { ecoleId: auth.ecoleId, cle: cleSequence } },
        create: { ecoleId: auth.ecoleId, cle: cleSequence, valeur: 1 },
        update: { valeur: { increment: 1 } },
      });
      const matricule = formatMatricule(anneeDebut, sequence.valeur, parametres.prefixes.matricule);

      const eleve = await tx.eleve.create({
        data: {
          ecoleId: auth.ecoleId,
          matricule,
          nom: input.nom,
          prenom: input.prenom,
          sexe: input.sexe,
          dateNaissance: naissance,
          lieuNaissance: input.lieuNaissance ?? null,
          telephone: input.telephone ?? null,
          adresse: input.adresse ?? null,
        },
      });

      if (input.tuteur) {
        const tuteur = await tx.tuteur.create({
          data: {
            ecoleId: auth.ecoleId,
            nom: input.tuteur.nom,
            prenom: input.tuteur.prenom,
            lien: input.tuteur.lien,
            telephone: input.tuteur.telephone ?? null,
            email: input.tuteur.email ?? null,
          },
        });
        await tx.eleveTuteur.create({
          data: { eleveId: eleve.id, tuteurId: tuteur.id, prioritaire: true },
        });
      }

      const inscription = await tx.inscription.create({
        data: {
          ecoleId: auth.ecoleId,
          eleveId: eleve.id,
          anneeScolaireId: annee.id,
          classeId: classe.id,
          statut: 'actif',
          dateEntree: new Date(),
        },
      });

      return { eleve, inscription };
    });

    await journaliser(app, {
      action: 'eleve.creer',
      entite: 'Eleve',
      entiteId: resultat.eleve.id,
      apres: {
        matricule: resultat.eleve.matricule,
        nom: resultat.eleve.nom,
        prenom: resultat.eleve.prenom,
        classe: classe.nom,
      },
      utilisateur: {
        id: auth.id,
        nom: auth.nom,
        prenom: auth.prenom,
        role: auth.role,
        ecoleId: auth.ecoleId,
      },
      ip: request.ip,
    });

    return reply.code(201).send({
      id: resultat.eleve.id,
      matricule: resultat.eleve.matricule,
      inscriptionId: resultat.inscription.id,
      eleve: {
        id: resultat.eleve.id,
        matricule: resultat.eleve.matricule,
        nom: resultat.eleve.nom,
        prenom: resultat.eleve.prenom,
      },
    });
  });

  // ─── Import CSV d'élèves ──────────────────────────────────────────────────
  interface LigneImportResultat {
    numero: number;
    valide: boolean;
    erreurs: string[];
    eleve: { nom: string; prenom: string; sexe: string; dateNaissance: string };
    classe: string;
    classeId: string | null;
    donnees?: { eleve: Omit<CreerEleveInput, 'inscription'>; classeId: string };
  }

  app.post('/import', { preHandler: [app.requirePermission('eleves.ecrire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(importElevesSchema, request.body);

    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { id: input.anneeScolaireId, ecoleId: auth.ecoleId },
      select: { id: true, dateDebut: true },
    });
    if (!annee) throw badRequest('ANNEE_INVALIDE', 'Année scolaire introuvable.');

    const classes = await app.prisma.classe.findMany({
      where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
      select: { id: true, nom: true },
    });
    const classeParNom = new Map(classes.map((c) => [c.nom.trim().toLowerCase(), c]));
    const classeParId = new Map(classes.map((c) => [c.id, c]));
    if (input.classeId && !classeParId.has(input.classeId)) {
      throw badRequest('CLASSE_INVALIDE', 'La classe par défaut n’appartient pas à l’année choisie.');
    }
    const classeDefaut = input.classeId ? classeParId.get(input.classeId)! : null;

    const normaliser = (v: string) =>
      v
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    const cleEleve = (nom: string, prenom: string, dateIso: string) =>
      `${normaliser(nom)}|${normaliser(prenom)}|${dateIso.slice(0, 10)}`;

    const [existants, rapport] = await Promise.all([
      app.prisma.eleve.findMany({
        where: { ecoleId: auth.ecoleId },
        select: { matricule: true, nom: true, prenom: true, dateNaissance: true },
      }),
      Promise.resolve(analyserImportEleves(input.csv)),
    ]);
    const dejaPresents = new Map(
      existants.map((e) => [
        cleEleve(e.nom, e.prenom, e.dateNaissance.toISOString().slice(0, 10)),
        e.matricule,
      ]),
    );
    const vusDansFichier = new Map<string, number>();

    const lignes: LigneImportResultat[] = rapport.lignes.map((ligne) => {
      if (!ligne.valide || !ligne.donnees) {
        return {
          numero: ligne.numero,
          valide: false,
          erreurs: ligne.erreurs,
          eleve: {
            nom: ligne.brut.nom ?? '',
            prenom: ligne.brut.prenom ?? '',
            sexe: ligne.brut.sexe ?? '',
            dateNaissance: ligne.brut.dateNaissance ?? '',
          },
          classe: ligne.brut.classe ?? '',
          classeId: null,
        };
      }
      const erreurs = [...ligne.erreurs];
      const d = ligne.donnees.eleve;
      const demande = ligne.donnees.classe;
      let classe: { id: string; nom: string } | null = null;
      if (demande) {
        const trouvee = classeParNom.get(demande.trim().toLowerCase());
        if (trouvee) classe = trouvee;
        else erreurs.push(`Classe « ${demande} » introuvable pour cette année.`);
      } else if (classeDefaut) {
        classe = classeDefaut;
      } else {
        erreurs.push('Aucune classe : renseignez la colonne « classe » ou choisissez une classe par défaut.');
      }

      const cle = cleEleve(d.nom, d.prenom, d.dateNaissance);
      const existant = dejaPresents.get(cle);
      if (existant) {
        erreurs.push(`Doublon probable : un élève avec ce nom, prénom et date de naissance existe déjà (${existant}).`);
      }
      const dejaVu = vusDansFichier.get(cle);
      if (dejaVu !== undefined) erreurs.push(`Doublon dans le fichier : déjà présent à la ligne ${dejaVu}.`);
      else vusDansFichier.set(cle, ligne.numero);

      const valide = erreurs.length === 0 && classe !== null;
      return {
        numero: ligne.numero,
        valide,
        erreurs,
        eleve: { nom: d.nom, prenom: d.prenom, sexe: d.sexe, dateNaissance: d.dateNaissance },
        classe: classe?.nom ?? demande ?? '',
        classeId: classe?.id ?? null,
        ...(valide && classe ? { donnees: { eleve: d, classeId: classe.id } } : {}),
      };
    });

    const valides = lignes.filter((l) => l.valide && l.donnees);
    const resume = {
      dryRun: input.dryRun === true,
      colonnesManquantes: rapport.colonnesManquantes,
      colonnesIgnorees: rapport.colonnesIgnorees,
      total: lignes.length,
      valides: valides.length,
      invalides: lignes.length - valides.length,
      importes: 0,
      lignes: lignes.map((l) => ({
        numero: l.numero,
        valide: l.valide,
        erreurs: l.erreurs,
        eleve: l.eleve,
        classe: l.classe,
        classeId: l.classeId,
      })),
    };

    if (input.dryRun || valides.length === 0) return reply.send(resume);

    const anneeDebut = annee.dateDebut.getUTCFullYear();
    const cleSequence = `MATRICULE:${anneeDebut}`;
    const parametres = await chargerParametresEcole(app, auth.ecoleId);
    const crees = await app.prisma.$transaction(
      async (tx) => {
        const sequence = await tx.sequence.upsert({
          where: { ecoleId_cle: { ecoleId: auth.ecoleId, cle: cleSequence } },
          create: { ecoleId: auth.ecoleId, cle: cleSequence, valeur: valides.length },
          update: { valeur: { increment: valides.length } },
        });
        let curseur = sequence.valeur - valides.length;
        const resultat: Array<{ id: string; matricule: string; nom: string; prenom: string; classe: string }> = [];

        for (const ligne of valides) {
          curseur += 1;
          const d = ligne.donnees!.eleve;
          const matricule = formatMatricule(anneeDebut, curseur, parametres.prefixes.matricule);
          const eleve = await tx.eleve.create({
            data: {
              ecoleId: auth.ecoleId,
              matricule,
              nom: d.nom,
              prenom: d.prenom,
              sexe: d.sexe,
              dateNaissance: new Date(`${d.dateNaissance}T00:00:00.000Z`),
              lieuNaissance: d.lieuNaissance ?? null,
              telephone: d.telephone ?? null,
              adresse: d.adresse ?? null,
            },
          });
          if (d.tuteur) {
            const tuteur = await tx.tuteur.create({
              data: {
                ecoleId: auth.ecoleId,
                nom: d.tuteur.nom,
                prenom: d.tuteur.prenom,
                lien: d.tuteur.lien,
                telephone: d.tuteur.telephone ?? null,
                email: d.tuteur.email ?? null,
              },
            });
            await tx.eleveTuteur.create({
              data: { eleveId: eleve.id, tuteurId: tuteur.id, prioritaire: true },
            });
          }
          await tx.inscription.create({
            data: {
              ecoleId: auth.ecoleId,
              eleveId: eleve.id,
              anneeScolaireId: annee.id,
              classeId: ligne.donnees!.classeId,
              statut: 'actif',
              dateEntree: new Date(),
            },
          });
          resultat.push({
            id: eleve.id,
            matricule,
            nom: eleve.nom,
            prenom: eleve.prenom,
            classe: ligne.classe,
          });
        }
        return resultat;
      },
      { timeout: 120_000 },
    );

    await journaliser(app, {
      action: 'eleves.importer',
      entite: 'Eleve',
      entiteId: null,
      apres: {
        importes: crees.length,
        ignores: lignes.length - crees.length,
        classeDefaut: classeDefaut?.nom ?? null,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send({ ...resume, importes: crees.length, crees });
  });

  // ─── Modification de la fiche élève ───────────────────────────────────────
  app.patch('/:id', { preHandler: [app.requirePermission('eleves.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierEleveSchema, request.body);

    const naissance = new Date(`${input.dateNaissance}T00:00:00.000Z`);
    if (Number.isNaN(naissance.getTime())) {
      throw badRequest('DATE_INVALIDE', 'Date de naissance invalide.');
    }
    if (naissance.getTime() > Date.now()) {
      throw badRequest('DATE_INVALIDE', 'La date de naissance ne peut pas être dans le futur.');
    }

    const eleve = await app.prisma.eleve.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        nom: true,
        prenom: true,
        tuteurs: {
          orderBy: { prioritaire: 'desc' },
          take: 1,
          select: { tuteurId: true },
        },
      },
    });
    if (!eleve) throw notFound('Élève introuvable.');

    const tuteurPrincipalId = eleve.tuteurs[0]?.tuteurId ?? null;
    const tuteur = input.tuteur;

    await app.prisma.$transaction(async (tx) => {
      await tx.eleve.update({
        where: { id },
        data: {
          nom: input.nom,
          prenom: input.prenom,
          sexe: input.sexe,
          dateNaissance: naissance,
          lieuNaissance: input.lieuNaissance ?? null,
          telephone: input.telephone ?? null,
          adresse: input.adresse ?? null,
        },
      });

      if (!tuteur) return;
      const donneesTuteur = {
        nom: tuteur.nom,
        prenom: tuteur.prenom,
        lien: tuteur.lien,
        telephone: tuteur.telephone ?? null,
        email: tuteur.email ?? null,
      };

      if (tuteur.id) {
        const lien = await tx.eleveTuteur.findUnique({
          where: { eleveId_tuteurId: { eleveId: id, tuteurId: tuteur.id } },
          select: { eleveId: true },
        });
        if (!lien) throw badRequest('TUTEUR_INVALIDE', 'Ce tuteur n’est pas rattaché à l’élève.');
        await tx.tuteur.update({ where: { id: tuteur.id }, data: donneesTuteur });
      } else if (tuteurPrincipalId) {
        await tx.tuteur.update({ where: { id: tuteurPrincipalId }, data: donneesTuteur });
      } else {
        const cree = await tx.tuteur.create({
          data: { ecoleId: auth.ecoleId, ...donneesTuteur },
        });
        await tx.eleveTuteur.create({
          data: { eleveId: id, tuteurId: cree.id, prioritaire: true },
        });
      }
    });

    await journaliser(app, {
      action: 'eleve.modifier',
      entite: 'Eleve',
      entiteId: id,
      avant: { nom: eleve.nom, prenom: eleve.prenom },
      apres: { nom: input.nom, prenom: input.prenom, tuteur: Boolean(tuteur) },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true, id };
  });

  // ─── Changement de statut d'inscription (transfert, abandon, exclusion…) ───
  app.post('/:id/statut', { preHandler: [app.requirePermission('eleves.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(changerStatutInscriptionSchema, request.body);

    const eleve = await app.prisma.eleve.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        inscriptions: {
          orderBy: { dateEntree: 'desc' },
          select: {
            id: true,
            statut: true,
            anneeScolaire: { select: { active: true, libelle: true } },
          },
        },
      },
    });
    if (!eleve) throw notFound('Élève introuvable.');

    const inscription = input.inscriptionId
      ? eleve.inscriptions.find((i) => i.id === input.inscriptionId)
      : (eleve.inscriptions.find((i) => i.anneeScolaire.active) ?? eleve.inscriptions[0]);
    if (!inscription) {
      throw badRequest(
        input.inscriptionId ? 'INSCRIPTION_INVALIDE' : 'INSCRIPTION_ABSENTE',
        input.inscriptionId
          ? 'Inscription introuvable pour cet élève.'
          : 'Cet élève n’a aucune inscription.',
      );
    }

    let dateSortie: Date | null = null;
    if (input.statut !== 'actif') {
      dateSortie = input.dateSortie ? new Date(`${input.dateSortie}T00:00:00.000Z`) : new Date();
      if (Number.isNaN(dateSortie.getTime())) {
        throw badRequest('DATE_INVALIDE', 'Date de sortie invalide.');
      }
    }

    await app.prisma.inscription.update({
      where: { id: inscription.id },
      data: {
        statut: input.statut,
        dateSortie,
        motif: input.statut === 'actif' ? null : (input.motif ?? null),
      },
    });

    await journaliser(app, {
      action: 'eleve.statut',
      entite: 'Inscription',
      entiteId: inscription.id,
      avant: { statut: inscription.statut },
      apres: { statut: input.statut, motif: input.motif ?? null, eleveId: id },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true, inscriptionId: inscription.id, statut: input.statut };
  });

  app.get('/:id', { preHandler: [app.requirePermission('eleves.lire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);

    const eleve = await app.prisma.eleve.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        matricule: true,
        nom: true,
        prenom: true,
        sexe: true,
        dateNaissance: true,
        lieuNaissance: true,
        telephone: true,
        adresse: true,
        photoPath: true,
        createdAt: true,
        inscriptions: {
          orderBy: { dateEntree: 'desc' },
          select: {
            id: true,
            statut: true,
            dateEntree: true,
            dateSortie: true,
            motif: true,
            decisionFinAnnee: true,
            classe: {
              select: { id: true, nom: true, niveau: { select: { libelle: true } }, serie: { select: { code: true } } },
            },
            anneeScolaire: { select: { id: true, libelle: true, active: true } },
          },
        },
        tuteurs: {
          orderBy: { prioritaire: 'desc' },
          select: {
            prioritaire: true,
            tuteur: {
              select: {
                id: true,
                nom: true,
                prenom: true,
                lien: true,
                telephone: true,
                email: true,
                profession: true,
              },
            },
          },
        },
        evenements: {
          orderBy: { date: 'desc' },
          take: 5,
          select: { id: true, date: true, type: true, motif: true, sanction: true, dureeJours: true },
        },
        _count: { select: { notes: true, presences: true } },
      },
    });
    if (!eleve) throw notFound('Élève introuvable.');

    const inscriptionActive =
      eleve.inscriptions.find((i) => i.anneeScolaire.active) ?? eleve.inscriptions[0] ?? null;

    let finance: {
      montantInscription: number;
      montantScolarite: number;
      remises: number;
      facture: number;
      montantDu: number;
      paye: number;
      solde: number;
      statut: 'solde' | 'partiel' | 'impaye' | 'trop_percu';
      paiements: Array<{
        id: string;
        montant: number;
        datePaiement: Date;
        mode: string;
        type: string;
        recuNumero: string;
        statut: string;
      }>;
    } | null = null;

    if (inscriptionActive) {
      const anneeScolaireId = inscriptionActive.anneeScolaire.id;
      const [frais, remises, paiements] = await Promise.all([
        app.prisma.fraisScolaire.findUnique({
          where: {
            classeId_anneeScolaireId: {
              classeId: inscriptionActive.classe.id,
              anneeScolaireId,
            },
          },
          select: { montantInscription: true, montantScolarite: true },
        }),
        app.prisma.remise.findMany({
          where: { eleveId: eleve.id, anneeScolaireId, actif: true },
          select: { type: true, valeur: true, actif: true },
        }),
        app.prisma.paiement.findMany({
          where: { eleveId: eleve.id, anneeScolaireId },
          orderBy: { datePaiement: 'desc' },
          select: {
            id: true,
            montant: true,
            datePaiement: true,
            mode: true,
            type: true,
            recuNumero: true,
            statut: true,
          },
        }),
      ]);

      const fraisEleve = {
        montantInscription: Number(frais?.montantInscription ?? 0),
        montantScolarite: Number(frais?.montantScolarite ?? 0),
        remises: remises.map((r) => ({
          type: r.type as 'montant' | 'pourcentage',
          valeur: Number(r.valeur),
          actif: r.actif,
        })),
      };
      const paiementsDomaine = paiements.map((p) => ({
        montant: Number(p.montant),
        statut: p.statut as 'valide' | 'annule',
      }));
      const du = montantDu(fraisEleve);
      const paye = totalPaye(paiementsDomaine);

      finance = {
        montantInscription: fraisEleve.montantInscription,
        montantScolarite: fraisEleve.montantScolarite,
        remises: montantFacture(fraisEleve) - du,
        facture: montantFacture(fraisEleve),
        montantDu: du,
        paye,
        solde: solde(fraisEleve, paiementsDomaine),
        statut: statutSolde(fraisEleve, paiementsDomaine),
        paiements: paiements.map((p) => ({ ...p, montant: Number(p.montant) })),
      };
    }

    return {
      eleve: {
        id: eleve.id,
        matricule: eleve.matricule,
        nom: eleve.nom,
        prenom: eleve.prenom,
        sexe: eleve.sexe,
        dateNaissance: eleve.dateNaissance,
        lieuNaissance: eleve.lieuNaissance,
        telephone: eleve.telephone,
        adresse: eleve.adresse,
        photoPath: eleve.photoPath,
        createdAt: eleve.createdAt,
      },
      inscriptions: eleve.inscriptions,
      tuteurs: eleve.tuteurs,
      finance,
      discipline: eleve.evenements,
      compteurs: eleve._count,
    };
  });

  // ─── Années scolaires (sélecteur de la liste des élèves) ──────────────────

  app.get('/annees', { preHandler: [app.requirePermission('eleves.lire')] }, async (request) => {
    const auth = request.authUser!;
    const annees = await app.prisma.anneeScolaire.findMany({
      where: { ecoleId: auth.ecoleId },
      orderBy: { dateDebut: 'desc' },
      select: { id: true, libelle: true, active: true, clotureeLe: true, dateDebut: true, dateFin: true },
    });
    return {
      annees: annees.map((annee) => ({
        id: annee.id,
        libelle: annee.libelle,
        active: annee.active,
        clotureeLe: annee.clotureeLe,
        dateDebut: annee.dateDebut,
        dateFin: annee.dateFin,
      })),
    };
  });

  // ─── Inscriptions : options, réinscription, changement de classe (P6) ─────

  // Années et classes proposables pour une nouvelle inscription de l'élève
  app.get(
    '/:id/inscription-options',
    { preHandler: [app.requirePermission('eleves.lire')] },
    async (request) => {
      const auth = request.authUser!;
      const { id } = parseOrThrow(idParamSchema, request.params);
      const eleve = await app.prisma.eleve.findFirst({
        where: { id, ecoleId: auth.ecoleId },
        select: { id: true, inscriptions: { select: { anneeScolaireId: true } } },
      });
      if (!eleve) throw notFound('Élève introuvable.');
      const dejaInscrit = new Set(eleve.inscriptions.map((i) => i.anneeScolaireId));
      const annees = await app.prisma.anneeScolaire.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { dateDebut: 'desc' },
        select: {
          id: true,
          libelle: true,
          active: true,
          clotureeLe: true,
          dateDebut: true,
          dateFin: true,
          classes: {
            orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
            select: {
              id: true,
              nom: true,
              niveau: { select: { libelle: true } },
              serie: { select: { code: true } },
            },
          },
        },
      });
      return {
        annees: annees.map((annee) => ({
          id: annee.id,
          libelle: annee.libelle,
          active: annee.active,
          clotureeLe: annee.clotureeLe,
          dateDebut: annee.dateDebut,
          dateFin: annee.dateFin,
          dejaInscrit: dejaInscrit.has(annee.id),
          classes: annee.classes.map((c) => ({
            id: c.id,
            nom: c.nom,
            niveau: c.niveau.libelle,
            serie: c.serie?.code ?? null,
          })),
        })),
      };
    },
  );

  // Réinscription : nouvelle inscription d'un élève dans une année non clôturée
  app.post('/:id/inscriptions', { preHandler: [app.requirePermission('eleves.ecrire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(creerInscriptionSchema, request.body);

    const eleve = await app.prisma.eleve.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, nom: true, prenom: true },
    });
    if (!eleve) throw notFound('Élève introuvable.');

    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { id: input.anneeScolaireId, ecoleId: auth.ecoleId },
      select: { id: true, libelle: true, active: true, clotureeLe: true },
    });
    if (!annee) throw badRequest('ANNEE_INVALIDE', 'Année scolaire introuvable.');
    if (annee.clotureeLe) {
      throw new AppError(409, 'ANNEE_CLOTUREE', `L’année ${annee.libelle} est clôturée : impossible d’y inscrire un élève.`);
    }

    const classe = await app.prisma.classe.findFirst({
      where: { id: input.classeId, ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
      select: { id: true, nom: true },
    });
    if (!classe) throw badRequest('CLASSE_INVALIDE', 'La classe n’appartient pas à cette année scolaire.');

    const existante = await app.prisma.inscription.findUnique({
      where: { eleveId_anneeScolaireId: { eleveId: eleve.id, anneeScolaireId: annee.id } },
      select: { id: true },
    });
    if (existante) {
      throw new AppError(409, 'ELEVE_DEJA_INSCRIT', `${eleve.prenom} ${eleve.nom} a déjà une inscription pour ${annee.libelle}.`);
    }

    const dateEntree = input.dateEntree ? new Date(`${input.dateEntree}T00:00:00.000Z`) : new Date();
    const creee = await app.prisma.inscription.create({
      data: {
        ecoleId: auth.ecoleId,
        eleveId: eleve.id,
        anneeScolaireId: annee.id,
        classeId: classe.id,
        statut: 'actif',
        dateEntree,
      },
      select: { id: true, statut: true, dateEntree: true },
    });

    await journaliser(app, {
      action: 'eleve.inscrire',
      entite: 'Inscription',
      entiteId: creee.id,
      apres: { eleveId: eleve.id, eleve: `${eleve.prenom} ${eleve.nom}`, annee: annee.libelle, classe: classe.nom },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send({
      inscriptionId: creee.id,
      statut: creee.statut,
      dateEntree: creee.dateEntree,
      anneeScolaireId: annee.id,
      annee: annee.libelle,
      classeId: classe.id,
      classe: classe.nom,
    });
  });

  // Changement de classe : déplace une inscription dans une autre classe de la même année
  app.patch(
    '/:id/inscriptions/:inscriptionId',
    { preHandler: [app.requirePermission('eleves.ecrire')] },
    async (request) => {
      const auth = request.authUser!;
      const params = parseOrThrow(inscriptionParamsSchema, request.params);
      const input = parseOrThrow(changerClasseSchema, request.body);

      const inscription = await app.prisma.inscription.findFirst({
        where: { id: params.inscriptionId, eleveId: params.id, ecoleId: auth.ecoleId },
        select: {
          id: true,
          classeId: true,
          anneeScolaireId: true,
          statut: true,
          classe: { select: { nom: true } },
          anneeScolaire: { select: { libelle: true, clotureeLe: true } },
        },
      });
      if (!inscription) throw notFound('Inscription introuvable pour cet élève.');
      if (inscription.anneeScolaire.clotureeLe) {
        throw new AppError(
          409,
          'ANNEE_CLOTUREE',
          `L’année ${inscription.anneeScolaire.libelle} est clôturée : la classe ne peut plus être modifiée.`,
        );
      }

      const classe = await app.prisma.classe.findFirst({
        where: { id: input.classeId, ecoleId: auth.ecoleId, anneeScolaireId: inscription.anneeScolaireId },
        select: { id: true, nom: true },
      });
      if (!classe) throw badRequest('CLASSE_INVALIDE', 'La classe n’appartient pas à l’année de l’inscription.');

      if (classe.id === inscription.classeId) {
        return { ok: true, inscriptionId: inscription.id, classeId: classe.id, classe: { id: classe.id, nom: classe.nom } };
      }

      await app.prisma.inscription.update({
        where: { id: inscription.id },
        data: { classeId: classe.id },
      });

      await journaliser(app, {
        action: 'eleve.changer_classe',
        entite: 'Inscription',
        entiteId: inscription.id,
        avant: { classe: inscription.classe.nom, annee: inscription.anneeScolaire.libelle },
        apres: { classe: classe.nom, annee: inscription.anneeScolaire.libelle, eleveId: params.id },
        utilisateur: auth,
        ip: request.ip,
      });

      return { ok: true, inscriptionId: inscription.id, classeId: classe.id, classe: { id: classe.id, nom: classe.nom } };
    },
  );
}
