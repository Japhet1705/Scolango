import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@scolango/db';
import {
  elevesQuerySchema,
  idParamSchema,
  montantDu,
  montantFacture,
  solde,
  statutSolde,
  totalPaye,
} from '@scolango/domain';
import { notFound } from '../lib/errors.js';
import { parseOrThrow } from '../lib/validation.js';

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
}
