import type { FastifyInstance } from 'fastify';
import {
  calculerMoyenneGenerale,
  tauxRecouvrement,
  type MatiereNotes,
  type NoteBrute,
} from '@scolango/domain';
import { chargerParametresEcole } from '../lib/parametres.js';

interface CompteurFrais {
  montantInscription: number;
  montantScolarite: number;
}

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('dashboard.lire')] }, async (request) => {
    const auth = request.authUser!;
    const ecoleId = auth.ecoleId;
    const parametres = await chargerParametresEcole(app, ecoleId);

    const [ecole, anneeActive] = await Promise.all([
      app.prisma.ecole.findUniqueOrThrow({
        where: { id: ecoleId },
        select: { id: true, nom: true, slug: true, ville: true, pays: true, devise: true },
      }),
      app.prisma.anneeScolaire.findFirst({
        where: { ecoleId, active: true },
        select: { id: true, libelle: true, dateDebut: true, dateFin: true },
      }),
    ]);

    if (!anneeActive) {
      return {
        ecole,
        annee: null,
        kpis: {
          eleves: 0,
          classes: 0,
          enseignants: 0,
          matieres: 0,
          tauxRecouvrement: 0,
          factureTotale: 0,
          encaisse: 0,
          resteAEncaisser: 0,
        },
        effectifsParClasse: [],
        repartitionSexe: { filles: 0, garcons: 0 },
        moyennesParPeriode: [],
        dernieresInscriptions: [],
        dernieresActivites: [],
      };
    }

    const anneeId = anneeActive.id;

    const [inscriptions, frais, remises, paiements, classes, periodes, notes, enseignants, matieres, activites] =
      await Promise.all([
        app.prisma.inscription.findMany({
          where: { ecoleId, anneeScolaireId: anneeId, statut: 'actif' },
          select: { eleveId: true, classeId: true, eleve: { select: { sexe: true } } },
        }),
        app.prisma.fraisScolaire.findMany({
          where: { ecoleId, anneeScolaireId: anneeId },
          select: { classeId: true, montantInscription: true, montantScolarite: true },
        }),
        app.prisma.remise.findMany({
          where: { ecoleId, anneeScolaireId: anneeId, actif: true },
          select: { eleveId: true, type: true, valeur: true },
        }),
        app.prisma.paiement.findMany({
          where: { ecoleId, anneeScolaireId: anneeId, statut: 'valide' },
          select: { eleveId: true, montant: true },
        }),
        app.prisma.classe.findMany({
          where: { ecoleId, anneeScolaireId: anneeId },
          orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
          select: {
            id: true,
            nom: true,
            niveau: { select: { libelle: true } },
            serie: { select: { code: true } },
          },
        }),
        app.prisma.periode.findMany({
          where: { ecoleId, anneeScolaireId: anneeId },
          orderBy: { ordre: 'asc' },
          select: { id: true, nom: true, ordre: true },
        }),
        app.prisma.note.findMany({
          where: { ecoleId, periode: { anneeScolaireId: anneeId } },
          select: {
            eleveId: true,
            periodeId: true,
            type: true,
            valeur: true,
            classeMatiere: { select: { id: true, coefficient: true } },
          },
        }),
        app.prisma.utilisateur.count({ where: { ecoleId, role: 'enseignant', actif: true } }),
        app.prisma.matiere.count({ where: { ecoleId } }),
        app.prisma.journalAudit.findMany({
          where: { ecoleId },
          orderBy: { createdAt: 'desc' },
          take: 6,
          select: {
            id: true,
            createdAt: true,
            utilisateurNom: true,
            role: true,
            action: true,
            entite: true,
            entiteId: true,
          },
        }),
      ]);

    // ── Finance par élève, avec les règles du domaine ──────────────────────
    const fraisParClasse = new Map<string, CompteurFrais>();
    for (const f of frais) {
      fraisParClasse.set(f.classeId, {
        montantInscription: Number(f.montantInscription),
        montantScolarite: Number(f.montantScolarite),
      });
    }
    const remisesParEleve = new Map<string, Array<{ type: 'montant' | 'pourcentage'; valeur: number; actif: boolean }>>();
    for (const r of remises) {
      const liste = remisesParEleve.get(r.eleveId) ?? [];
      liste.push({
        type: r.type as 'montant' | 'pourcentage',
        valeur: Number(r.valeur),
        actif: true,
      });
      remisesParEleve.set(r.eleveId, liste);
    }
    const paiementsParEleve = new Map<string, number>();
    for (const p of paiements) {
      paiementsParEleve.set(p.eleveId, (paiementsParEleve.get(p.eleveId) ?? 0) + Number(p.montant));
    }

    let factureTotale = 0;
    let montantDuTotal = 0;
    let encaisse = 0;

    const effectifs = new Map<string, { effectif: number; filles: number; garcons: number }>();
    let filles = 0;
    let garcons = 0;

    for (const ins of inscriptions) {
      const f = fraisParClasse.get(ins.classeId);
      const fraisEleve = {
        montantInscription: f?.montantInscription ?? 0,
        montantScolarite: f?.montantScolarite ?? 0,
        remises: remisesParEleve.get(ins.eleveId) ?? [],
      };
      // Calcul local du montant dû pour agréger sans requête supplémentaire.
      const facture = fraisEleve.montantInscription + fraisEleve.montantScolarite;
      let remiseTotale = 0;
      for (const r of fraisEleve.remises) {
        if (r.actif === false || r.valeur <= 0) continue;
        const brut = r.type === 'pourcentage' ? (facture * r.valeur) / 100 : r.valeur;
        remiseTotale += Math.min(Math.round(brut), facture);
      }
      const du = Math.max(0, facture - Math.min(remiseTotale, facture));
      const paye = Math.min(paiementsParEleve.get(ins.eleveId) ?? 0, du);

      factureTotale += facture;
      montantDuTotal += du;
      encaisse += paye;

      const courant = effectifs.get(ins.classeId) ?? { effectif: 0, filles: 0, garcons: 0 };
      courant.effectif += 1;
      if (ins.eleve.sexe === 'F') {
        courant.filles += 1;
        filles += 1;
      } else {
        courant.garcons += 1;
        garcons += 1;
      }
      effectifs.set(ins.classeId, courant);
    }

    const effectifsParClasse = classes.map((c) => {
      const e = effectifs.get(c.id) ?? { effectif: 0, filles: 0, garcons: 0 };
      return {
        classeId: c.id,
        nom: c.nom,
        niveau: c.niveau.libelle,
        serie: c.serie?.code ?? null,
        effectif: e.effectif,
        filles: e.filles,
        garcons: e.garcons,
      };
    });

    // ── Moyennes par période (moteur du domaine) ────────────────────────────
    type GroupeNotes = Map<string, { coefficient: number; notes: NoteBrute[] }>;
    const parPeriode = new Map<string, Map<string, GroupeNotes>>(); // periodeId → eleveId → matiere
    for (const note of notes) {
      let parEleve = parPeriode.get(note.periodeId);
      if (!parEleve) {
        parEleve = new Map();
        parPeriode.set(note.periodeId, parEleve);
      }
      let parMatiere = parEleve.get(note.eleveId);
      if (!parMatiere) {
        parMatiere = new Map();
        parEleve.set(note.eleveId, parMatiere);
      }
      const cmId = note.classeMatiere.id;
      const groupe = parMatiere.get(cmId) ?? {
        coefficient: note.classeMatiere.coefficient,
        notes: [],
      };
      groupe.notes.push({ type: note.type as NoteBrute['type'], valeur: Number(note.valeur) });
      parMatiere.set(cmId, groupe);
    }

    const moyennesParPeriode = periodes.map((periode) => {
      const parEleve = parPeriode.get(periode.id);
      if (!parEleve || parEleve.size === 0) {
        return { periodeId: periode.id, nom: periode.nom, ordre: periode.ordre, moyenne: null, effectif: 0 };
      }
      let somme = 0;
      let effectif = 0;
      for (const parMatiere of parEleve.values()) {
        const matieres: MatiereNotes[] = [];
        for (const [matiereId, groupe] of parMatiere.entries()) {
          matieres.push({ matiereId, coefficient: groupe.coefficient, notes: groupe.notes });
        }
        const resultat = calculerMoyenneGenerale(matieres, parametres.notation);
        if (resultat.moyenne !== null) {
          somme += resultat.moyenne;
          effectif += 1;
        }
      }
      return {
        periodeId: periode.id,
        nom: periode.nom,
        ordre: periode.ordre,
        moyenne: effectif > 0 ? Math.round((somme / effectif) * 100) / 100 : null,
        effectif,
      };
    });

    // ── Dernières inscriptions & activités ──────────────────────────────────
    const [dernieresInscriptions, journal] = await Promise.all([
      app.prisma.inscription.findMany({
        where: { ecoleId, anneeScolaireId: anneeId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          dateEntree: true,
          createdAt: true,
          eleve: { select: { id: true, nom: true, prenom: true, matricule: true } },
          classe: { select: { nom: true } },
        },
      }),
      activites,
    ]);

    return {
      ecole,
      annee: { id: anneeActive.id, libelle: anneeActive.libelle },
      kpis: {
        eleves: inscriptions.length,
        classes: classes.length,
        enseignants,
        matieres,
        tauxRecouvrement: tauxRecouvrement(montantDuTotal, encaisse),
        factureTotale,
        encaisse: Math.round(encaisse),
        resteAEncaisser: Math.max(0, Math.round(montantDuTotal - encaisse)),
      },
      effectifsParClasse,
      repartitionSexe: { filles, garcons },
      moyennesParPeriode,
      dernieresInscriptions: dernieresInscriptions.map((i) => ({
        id: i.id,
        dateEntree: i.dateEntree,
        eleve: i.eleve,
        classe: i.classe,
      })),
      dernieresActivites: journal,
    };
  });
}
