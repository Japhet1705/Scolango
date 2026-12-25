/**
 * Routes Pilotage (P6) : statistiques complètes d'une année (effectifs,
 * réussite par période et par classe, finances, assiduité, discipline,
 * impayés à relancer), clôture d'année transactionnelle et historique.
 */
import type { FastifyInstance } from 'fastify';
import { AppError, notFound } from '../lib/errors.js';
import {
  archivesQuerySchema,
  calculerMoyenneAnnuelle,
  calculerMoyenneGenerale,
  can,
  classeSuivanteProposee,
  clotureSchema,
  compterAssiduite,
  decalerDateUnAn,
  decisionFinAnnee,
  joursAbsenceDistincts,
  lireParametres,
  montantDu,
  montantFacture,
  nombreJoursOuvres,
  propositionReinscription,
  proposerAnneeSuivante,
  statistiquesMoyennes,
  statistiquesQuerySchema,
  statutSortieCloture,
  tauxPresence,
  tauxRecouvrement,
  totalPaye,
  type ClasseRef,
  type FraisEleve,
  type MatiereNotes,
  type NoteBrute,
  type PeriodeMoyenne,
  type PoidsMoyenne,
  type StatutPresence,
} from '@scolango/domain';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';
import { chargerParametresEcole } from '../lib/parametres.js';

const dateOu = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const isoDe = (date: Date): string => date.toISOString().slice(0, 10);
const aujourdHui = (): string => new Date().toISOString().slice(0, 10);
const enNombre = (valeur: unknown): number => Number(valeur ?? 0);

interface AnneeStats {
  id: string;
  libelle: string;
  dateDebut: Date;
  dateFin: Date;
  active: boolean;
  clotureeLe: Date | null;
}

const versAnneeResume = (annee: AnneeStats) => ({
  id: annee.id,
  libelle: annee.libelle,
  dateDebut: isoDe(annee.dateDebut),
  dateFin: isoDe(annee.dateFin),
  active: annee.active,
  clotureeLe: annee.clotureeLe ? annee.clotureeLe.toISOString() : null,
});

type GroupeNotes = Map<string, { coefficient: number; notes: NoteBrute[] }>;

/**
 * Moyennes générales par période et moyennes annuelles des élèves inscrits,
 * à partir des notes brutes (mêmes règles que le bulletin).
 */
function calculerMoyennes(
  periodes: ReadonlyArray<{ id: string; ordre: number }>,
  inscriptions: ReadonlyArray<{ eleveId: string }>,
  notes: ReadonlyArray<{
    eleveId: string;
    periodeId: string;
    type: string;
    valeur: unknown;
    classeMatiere: { id: string; coefficient: number };
  }>,
  poids: PoidsMoyenne,
) {
  const notesParPeriode = new Map<string, Map<string, GroupeNotes>>(); // periodeId → eleveId → classeMatiere
  for (const note of notes) {
    let parEleve = notesParPeriode.get(note.periodeId);
    if (!parEleve) {
      parEleve = new Map();
      notesParPeriode.set(note.periodeId, parEleve);
    }
    let parMatiere = parEleve.get(note.eleveId);
    if (!parMatiere) {
      parMatiere = new Map();
      parEleve.set(note.eleveId, parMatiere);
    }
    const cmId = note.classeMatiere.id;
    const groupe = parMatiere.get(cmId) ?? { coefficient: note.classeMatiere.coefficient, notes: [] };
    groupe.notes.push({ type: note.type as NoteBrute['type'], valeur: Number(note.valeur) });
    parMatiere.set(cmId, groupe);
  }

  const moyenneParPeriode = new Map<string, Map<string, number>>(); // periodeId → eleveId → moyenne
  for (const periode of periodes) {
    const parEleve = notesParPeriode.get(periode.id);
    const resultats = new Map<string, number>();
    if (parEleve) {
      for (const [eleveId, parMatiere] of parEleve) {
        const matieres: MatiereNotes[] = [];
        for (const [matiereId, groupe] of parMatiere) {
          matieres.push({ matiereId, coefficient: groupe.coefficient, notes: groupe.notes });
        }
        const moyenne = calculerMoyenneGenerale(matieres, poids).moyenne;
        if (moyenne !== null) resultats.set(eleveId, moyenne);
      }
    }
    moyenneParPeriode.set(periode.id, resultats);
  }

  const moyenneAnnuelle = new Map<string, number | null>();
  const moyenneParEleveEtPeriode = new Map<string, Map<string, number | null>>();
  for (const ins of inscriptions) {
    const parPeriode = new Map<string, number | null>();
    const periodesEleve: PeriodeMoyenne[] = periodes.map((p) => {
      const moyenne = moyenneParPeriode.get(p.id)?.get(ins.eleveId) ?? null;
      parPeriode.set(p.id, moyenne);
      return { moyenne, coefficient: 1 };
    });
    moyenneParEleveEtPeriode.set(ins.eleveId, parPeriode);
    moyenneAnnuelle.set(ins.eleveId, calculerMoyenneAnnuelle(periodesEleve));
  }

  return { moyenneParPeriode, moyenneAnnuelle, moyenneParEleveEtPeriode };
}

// ─── Statistiques de l'année ────────────────────────────────────────────────

async function chargerStatistiques(app: FastifyInstance, ecoleId: string, annee: AnneeStats) {
  const anneeId = annee.id;
  const parametres = await chargerParametresEcole(app, ecoleId);
  const [classes, inscriptions, periodes, notes, frais, remises, paiements, presences, discipline] =
    await Promise.all([
      app.prisma.classe.findMany({
        where: { ecoleId, anneeScolaireId: anneeId },
        orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
        select: {
          id: true,
          nom: true,
          niveau: { select: { libelle: true, ordre: true } },
          serie: { select: { code: true } },
        },
      }),
      app.prisma.inscription.findMany({
        where: { ecoleId, anneeScolaireId: anneeId, statut: 'actif' },
        select: { eleveId: true, classeId: true, eleve: { select: { sexe: true } } },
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
        select: { id: true, eleveId: true, montant: true, mode: true },
      }),
      app.prisma.presence.findMany({
        where: { ecoleId, date: { gte: annee.dateDebut, lte: annee.dateFin } },
        select: { eleveId: true, date: true, statut: true, justifie: true },
      }),
      app.prisma.evenementDiscipline.findMany({
        where: { ecoleId, date: { gte: annee.dateDebut, lte: annee.dateFin } },
        select: { eleveId: true, type: true },
      }),
    ]);

  const eleveClasse = new Map(inscriptions.map((i) => [i.eleveId, i.classeId]));
  const classeNom = new Map(classes.map((c) => [c.id, c.nom]));

  // ── Effectifs ─────────────────────────────────────────────────────────────
  const effectifsParClasse = classes.map((c) => ({
    classeId: c.id,
    nom: c.nom,
    effectif: 0,
    filles: 0,
    garcons: 0,
  }));
  const effectifMap = new Map(effectifsParClasse.map((e) => [e.classeId, e]));
  for (const ins of inscriptions) {
    const ligne = effectifMap.get(ins.classeId);
    if (!ligne) continue;
    ligne.effectif += 1;
    if (ins.eleve.sexe === 'F') ligne.filles += 1;
    else ligne.garcons += 1;
  }
  const totalFilles = inscriptions.filter((i) => i.eleve.sexe === 'F').length;
  const effectifs = {
    total: inscriptions.length,
    filles: totalFilles,
    garcons: inscriptions.length - totalFilles,
    parClasse: effectifsParClasse,
  };

  // ── Réussite ──────────────────────────────────────────────────────────────
  const notesDesInscrits = notes.filter((n) => eleveClasse.has(n.eleveId));
  const { moyenneParPeriode, moyenneAnnuelle } = calculerMoyennes(periodes, inscriptions, notesDesInscrits, parametres.notation);

  const reussiteParPeriode = periodes.map((periode) => {
    const parEleve = moyenneParPeriode.get(periode.id) ?? new Map<string, number>();
    const stats = statistiquesMoyennes(inscriptions.map((i) => parEleve.get(i.eleveId) ?? null));
    return { periodeId: periode.id, nom: periode.nom, ordre: periode.ordre, ...stats };
  });

  const reussiteParClasse = classes.map((classe) => {
    const stats = statistiquesMoyennes(
      inscriptions.filter((i) => i.classeId === classe.id).map((i) => moyenneAnnuelle.get(i.eleveId) ?? null),
    );
    return { classeId: classe.id, nom: classe.nom, ...stats };
  });
  const globale = statistiquesMoyennes(inscriptions.map((i) => moyenneAnnuelle.get(i.eleveId) ?? null));
  const reussite = { parPeriode: reussiteParPeriode, parClasse: reussiteParClasse, globale };

  // ── Finances ──────────────────────────────────────────────────────────────
  const fraisParClasse = new Map(
    frais.map((f) => [
      f.classeId,
      { montantInscription: enNombre(f.montantInscription), montantScolarite: enNombre(f.montantScolarite) },
    ]),
  );
  const remisesParEleve = new Map<
    string,
    Array<{ type: 'montant' | 'pourcentage'; valeur: number; actif: boolean }>
  >();
  for (const r of remises) {
    const liste = remisesParEleve.get(r.eleveId) ?? [];
    liste.push({ type: r.type as 'montant' | 'pourcentage', valeur: enNombre(r.valeur), actif: true });
    remisesParEleve.set(r.eleveId, liste);
  }
  const paiementsParEleve = new Map<string, Array<{ montant: number; statut: 'valide' | 'annule' }>>();
  const parModeMap = new Map<string, { mode: string; montant: number; nb: number }>();
  for (const p of paiements) {
    const montant = enNombre(p.montant);
    const liste = paiementsParEleve.get(p.eleveId) ?? [];
    liste.push({ montant, statut: 'valide' });
    paiementsParEleve.set(p.eleveId, liste);
    const mode = parModeMap.get(p.mode) ?? { mode: p.mode, montant: 0, nb: 0 };
    mode.montant += montant;
    mode.nb += 1;
    parModeMap.set(p.mode, mode);
  }

  interface LigneFinance {
    classeId: string;
    facture: number;
    remise: number;
    montantDu: number;
    encaisse: number;
    solde: number;
  }
  const lignesFinance: LigneFinance[] = inscriptions.map((ins) => {
    const fraisClasse = fraisParClasse.get(ins.classeId);
    const fraisEleve: FraisEleve = {
      montantInscription: fraisClasse?.montantInscription ?? 0,
      montantScolarite: fraisClasse?.montantScolarite ?? 0,
      remises: remisesParEleve.get(ins.eleveId) ?? [],
    };
    const facture = montantFacture(fraisEleve);
    const du = montantDu(fraisEleve);
    const paye = totalPaye(paiementsParEleve.get(ins.eleveId) ?? []);
    return { classeId: ins.classeId, facture, remise: facture - du, montantDu: du, encaisse: paye, solde: du - paye };
  });

  const financesParClasse = classes.map((classe) => {
    const lignes = lignesFinance.filter((l) => l.classeId === classe.id);
    const total = {
      facture: lignes.reduce((s, l) => s + l.facture, 0),
      remise: lignes.reduce((s, l) => s + l.remise, 0),
      montantDu: lignes.reduce((s, l) => s + l.montantDu, 0),
      encaisse: lignes.reduce((s, l) => s + l.encaisse, 0),
      reste: lignes.reduce((s, l) => s + Math.max(0, l.solde), 0),
    };
    return {
      classeId: classe.id,
      nom: classe.nom,
      effectif: lignes.length,
      ...total,
      tauxRecouvrement: tauxRecouvrement(total.montantDu, total.encaisse),
    };
  });

  const financeTotaux = {
    factureTotale: lignesFinance.reduce((s, l) => s + l.facture, 0),
    remisesTotales: lignesFinance.reduce((s, l) => s + l.remise, 0),
    montantDuTotal: lignesFinance.reduce((s, l) => s + l.montantDu, 0),
    encaisse: lignesFinance.reduce((s, l) => s + l.encaisse, 0),
    reste: lignesFinance.reduce((s, l) => s + Math.max(0, l.solde), 0),
  };
  const finances = {
    ...financeTotaux,
    tauxRecouvrement: tauxRecouvrement(financeTotaux.montantDuTotal, financeTotaux.encaisse),
    parClasse: financesParClasse,
    parMode: [...parModeMap.values()].sort((a, b) => b.montant - a.montant),
  };

  // ── Assiduité ─────────────────────────────────────────────────────────────
  const evenements = presences
    .filter((p) => eleveClasse.has(p.eleveId))
    .map((p) => ({ eleveId: p.eleveId, statut: p.statut as StatutPresence, justifie: p.justifie, date: isoDe(p.date) }));
  const finPeriode = isoDe(annee.dateFin) < aujourdHui() ? isoDe(annee.dateFin) : aujourdHui();
  const joursOuvres =
    finPeriode >= isoDe(annee.dateDebut)
      ? nombreJoursOuvres(isoDe(annee.dateDebut), finPeriode, parametres.joursClasse, parametres.feries)
      : 0;
  const totalAssiduite = compterAssiduite(evenements);
  const assiduite = {
    joursOuvres,
    ...totalAssiduite,
    tauxPresence: tauxPresence(joursAbsenceDistincts(evenements), joursOuvres),
    parClasse: classes.map((classe) => {
      const deClasse = evenements.filter((e) => eleveClasse.get(e.eleveId) === classe.id);
      return {
        classeId: classe.id,
        nom: classe.nom,
        ...compterAssiduite(deClasse),
        tauxPresence: tauxPresence(joursAbsenceDistincts(deClasse), joursOuvres),
      };
    }),
  };

  // ── Discipline ────────────────────────────────────────────────────────────
  const parType: Record<string, number> = {};
  let totalDiscipline = 0;
  for (const evenement of discipline) {
    if (!eleveClasse.has(evenement.eleveId)) continue;
    parType[evenement.type] = (parType[evenement.type] ?? 0) + 1;
    totalDiscipline += 1;
  }
  const disciplineStats = { total: totalDiscipline, parType };

  // ── Impayés à relancer (année en cours uniquement) ───────────────────────
  const anneeEnCours = annee.active && !annee.clotureeLe;
  const impayes: {
    disponible: boolean;
    total: number;
    montant: number;
    liste: Array<{
      eleveId: string;
      matricule: string;
      nom: string;
      prenom: string;
      classe: { id: string; nom: string } | null;
      tuteur: { nom: string; prenom: string; telephone: string | null; lien: string } | null;
      montantEchu: number;
      soldeTotal: number;
      joursRetardMax: number;
      echeances: Array<{ libelle: string; dateLimite: string; reste: number; joursRetard: number }>;
    }>;
  } = { disponible: anneeEnCours, total: 0, montant: 0, liste: [] };

  if (anneeEnCours) {
    const aujourdHuiDate = dateOu(aujourdHui());
    const [echeancesEnRetard, paiementsEcheance, tuteurs] = await Promise.all([
      app.prisma.echeance.findMany({
        where: {
          fraisScolaire: { ecoleId, anneeScolaireId: anneeId },
          dateLimite: { lt: aujourdHuiDate },
        },
        orderBy: { dateLimite: 'asc' },
        select: {
          id: true,
          libelle: true,
          montant: true,
          dateLimite: true,
          fraisScolaire: { select: { classeId: true } },
        },
      }),
      app.prisma.paiement.findMany({
        where: { ecoleId, anneeScolaireId: anneeId, statut: 'valide', echeanceId: { not: null } },
        select: { echeanceId: true, eleveId: true, montant: true },
      }),
      app.prisma.eleveTuteur.findMany({
        where: { eleve: { ecoleId, inscriptions: { some: { anneeScolaireId: anneeId } } } },
        orderBy: [{ prioritaire: 'desc' }],
        select: {
          eleveId: true,
          tuteur: { select: { nom: true, prenom: true, telephone: true, lien: true } },
        },
      }),
    ]);

    const payeParEcheance = new Map<string, Map<string, number>>();
    for (const p of paiementsEcheance) {
      if (!p.echeanceId) continue;
      const parEleve = payeParEcheance.get(p.echeanceId) ?? new Map<string, number>();
      parEleve.set(p.eleveId, (parEleve.get(p.eleveId) ?? 0) + enNombre(p.montant));
      payeParEcheance.set(p.echeanceId, parEleve);
    }
    const tuteurParEleve = new Map<string, { nom: string; prenom: string; telephone: string | null; lien: string }>();
    for (const et of tuteurs) {
      if (!tuteurParEleve.has(et.eleveId)) tuteurParEleve.set(et.eleveId, et.tuteur);
    }
    const eleves = await app.prisma.eleve.findMany({
      where: { id: { in: [...eleveClasse.keys()] } },
      select: { id: true, matricule: true, nom: true, prenom: true },
    });
    const eleveInfos = new Map(eleves.map((e) => [e.id, e]));
    const soldeParEleve = new Map(lignesFinance.map((l, index) => [inscriptions[index]!.eleveId, l.solde]));

    const liste: typeof impayes.liste = [];
    for (const ins of inscriptions) {
      const eleve = eleveInfos.get(ins.eleveId);
      if (!eleve) continue;
      const echeancesEleve = echeancesEnRetard
        .filter((e) => e.fraisScolaire.classeId === ins.classeId)
        .map((e) => {
          const paye = payeParEcheance.get(e.id)?.get(ins.eleveId) ?? 0;
          const reste = Math.max(0, enNombre(e.montant) - paye);
          const joursRetard = Math.max(
            0,
            Math.floor((aujourdHuiDate.getTime() - e.dateLimite.getTime()) / 86_400_000),
          );
          return { libelle: e.libelle, dateLimite: isoDe(e.dateLimite), reste, joursRetard };
        })
        .filter((e) => e.reste > 0.005);
      if (echeancesEleve.length === 0) continue;
      liste.push({
        eleveId: eleve.id,
        matricule: eleve.matricule,
        nom: eleve.nom,
        prenom: eleve.prenom,
        classe: { id: ins.classeId, nom: classeNom.get(ins.classeId) ?? '' },
        tuteur: tuteurParEleve.get(eleve.id) ?? null,
        montantEchu: echeancesEleve.reduce((s, e) => s + e.reste, 0),
        soldeTotal: Math.max(0, soldeParEleve.get(eleve.id) ?? 0),
        joursRetardMax: Math.max(...echeancesEleve.map((e) => e.joursRetard)),
        echeances: echeancesEleve,
      });
    }
    liste.sort((a, b) => b.montantEchu - a.montantEchu || a.nom.localeCompare(b.nom, 'fr'));
    impayes.liste = liste;
    impayes.total = liste.length;
    impayes.montant = liste.reduce((s, l) => s + l.montantEchu, 0);
  }

  return { annee: versAnneeResume(annee), effectifs, reussite, finances, assiduite, discipline: disciplineStats, impayes };
}

// ─── Clôture : préparation ──────────────────────────────────────────────────

async function chargerApercuCloture(app: FastifyInstance, ecoleId: string, annee: AnneeStats) {
  const parametres = await chargerParametresEcole(app, ecoleId);
  const [classes, inscriptions, periodes, notes] = await Promise.all([
    app.prisma.classe.findMany({
      where: { ecoleId, anneeScolaireId: annee.id },
      orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
      select: {
        id: true,
        nom: true,
        serieId: true,
        niveau: { select: { libelle: true, ordre: true } },
        serie: { select: { code: true } },
      },
    }),
    app.prisma.inscription.findMany({
      where: { ecoleId, anneeScolaireId: annee.id, statut: 'actif' },
      select: {
        id: true,
        eleveId: true,
        classeId: true,
        eleve: { select: { matricule: true, nom: true, prenom: true } },
      },
    }),
    app.prisma.periode.findMany({
      where: { ecoleId, anneeScolaireId: annee.id },
      orderBy: { ordre: 'asc' },
      select: { id: true, nom: true, type: true, ordre: true, dateDebut: true, dateFin: true, dateLimiteSaisie: true, coefficient: true },
    }),
    app.prisma.note.findMany({
      where: { ecoleId, periode: { anneeScolaireId: annee.id } },
      select: {
        eleveId: true,
        periodeId: true,
        type: true,
        valeur: true,
        classeMatiere: { select: { id: true, coefficient: true } },
      },
    }),
  ]);

  const { moyenneAnnuelle } = calculerMoyennes(periodes, inscriptions, notes, parametres.notation);
  const refs: ClasseRef[] = classes.map((c) => ({
    id: c.id,
    nom: c.nom,
    niveauOrdre: c.niveau.ordre,
    serieId: c.serieId,
  }));
  const refsParId = new Map(refs.map((r) => [r.id, r]));
  const classeNom = new Map(classes.map((c) => [c.id, c.nom]));

  const eleves = inscriptions
    .map((ins) => {
      const ref = refsParId.get(ins.classeId)!;
      const moyenne = moyenneAnnuelle.get(ins.eleveId) ?? null;
      const decisionProposee = decisionFinAnnee(moyenne, parametres.decisions);
      const suivante = classeSuivanteProposee(ref, refs);
      const proposition = propositionReinscription(decisionProposee, ins.classeId, suivante?.id ?? null);
      return {
        inscriptionId: ins.id,
        eleveId: ins.eleveId,
        matricule: ins.eleve.matricule,
        nom: ins.eleve.nom,
        prenom: ins.eleve.prenom,
        classe: { id: ins.classeId, nom: classeNom.get(ins.classeId) ?? '' },
        moyenneAnnuelle: moyenne,
        decisionProposee,
        reinscrire: proposition.reinscrire,
        classeCibleId: proposition.classeCibleId,
      };
    })
    .sort(
      (a, b) =>
        (refsParId.get(a.classe.id)?.niveauOrdre ?? 0) - (refsParId.get(b.classe.id)?.niveauOrdre ?? 0) ||
        a.classe.nom.localeCompare(b.classe.nom, 'fr') ||
        a.nom.localeCompare(b.nom, 'fr') ||
        a.prenom.localeCompare(b.prenom, 'fr'),
    );

  const propositionAnnee = proposerAnneeSuivante({
    libelle: annee.libelle,
    dateDebut: annee.dateDebut,
    dateFin: annee.dateFin,
  });

  return {
    annee: versAnneeResume(annee),
    anneeSuivante: {
      libelle: propositionAnnee.libelle,
      dateDebut: isoDe(propositionAnnee.dateDebut),
      dateFin: isoDe(propositionAnnee.dateFin),
    },
    classesSuivantes: classes.map((c, index) => ({
      sourceId: c.id,
      nom: c.nom,
      niveau: c.niveau.libelle,
      ordre: c.niveau.ordre,
      serie: c.serie?.code ?? null,
      serieId: c.serieId,
      ordreAffichage: index,
    })),
    periodes: periodes.map((p) => ({
      nom: p.nom,
      type: p.type,
      ordre: p.ordre,
      dateDebut: p.dateDebut ? isoDe(decalerDateUnAn(p.dateDebut)) : null,
      dateFin: p.dateFin ? isoDe(decalerDateUnAn(p.dateFin)) : null,
      dateLimiteSaisie: p.dateLimiteSaisie ? isoDe(decalerDateUnAn(p.dateLimiteSaisie)) : null,
      coefficient: p.coefficient,
    })),
    eleves,
  };
}

// ─── Routes ─────────────────────────────────────────────────────────────────

export async function pilotageRoutes(app: FastifyInstance): Promise<void> {
  // Statistiques complètes de l'année active ou d'une année archivée
  app.get('/statistiques', { preHandler: [app.requirePermission('statistiques.lire')] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(statistiquesQuerySchema, request.query);
    const annees = await app.prisma.anneeScolaire.findMany({
      where: { ecoleId: auth.ecoleId },
      orderBy: { dateDebut: 'desc' },
      select: { id: true, libelle: true, dateDebut: true, dateFin: true, active: true, clotureeLe: true },
    });
    const annee = query.anneeId
      ? annees.find((a) => a.id === query.anneeId)
      : (annees.find((a) => a.active) ?? annees[0]);
    if (!annee) {
      throw query.anneeId ? notFound('Année scolaire introuvable.') : notFound('Aucune année scolaire enregistrée.');
    }
    const [stats, ecole] = await Promise.all([
      chargerStatistiques(app, auth.ecoleId, annee),
      app.prisma.ecole.findUnique({ where: { id: auth.ecoleId }, select: { devise: true } }),
    ]);
    return { ...stats, devise: ecole?.devise ?? 'XOF', annees: annees.map(versAnneeResume) };
  });

  // Archives d'une année : classes et périodes pour réimprimer les bulletins
  app.get('/archives', { preHandler: [app.requirePermission('statistiques.lire')] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(archivesQuerySchema, request.query);
    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { id: query.anneeId, ecoleId: auth.ecoleId },
      select: { id: true, libelle: true, dateDebut: true, dateFin: true, active: true, clotureeLe: true },
    });
    if (!annee) throw notFound('Année scolaire introuvable.');
    const [classes, periodes] = await Promise.all([
      app.prisma.classe.findMany({
        where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
        orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
        select: {
          id: true,
          nom: true,
          niveau: { select: { libelle: true } },
          serie: { select: { code: true } },
          _count: { select: { inscriptions: { where: { statut: 'actif' } } } },
        },
      }),
      app.prisma.periode.findMany({
        where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
        orderBy: { ordre: 'asc' },
        select: { id: true, nom: true, ordre: true, verrouillee: true, type: true },
      }),
    ]);
    return {
      annee: versAnneeResume(annee),
      peutImprimerBulletins: can(auth.role, 'notes.lire'),
      classes: classes.map((c) => ({
        id: c.id,
        nom: c.nom,
        niveau: c.niveau.libelle,
        serie: c.serie?.code ?? null,
        effectif: c._count.inscriptions,
      })),
      periodes: periodes.map((p) => ({ id: p.id, nom: p.nom, ordre: p.ordre, type: p.type, verrouillee: p.verrouillee })),
    };
  });

  // Préparation de la clôture : décisions et réinscriptions proposées
  app.get('/cloture/apercu', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request) => {
    const auth = request.authUser!;
    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { ecoleId: auth.ecoleId, active: true },
      select: { id: true, libelle: true, dateDebut: true, dateFin: true, active: true, clotureeLe: true },
    });
    if (!annee) {
      throw new AppError(409, 'AUCUNE_ANNEE_ACTIVE', 'Aucune année scolaire active à clôturer.');
    }
    if (annee.clotureeLe) {
      throw new AppError(409, 'ANNEE_DEJA_CLOTUREE', 'L’année active est déjà clôturée.');
    }
    return chargerApercuCloture(app, auth.ecoleId, annee);
  });

  // Clôture d'année : transaction unique (archive, année suivante, classes,
  // périodes, frais, échéances et inscriptions de l'année suivante).
  app.post('/cloture', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const ecoleId = auth.ecoleId;
    const input = parseOrThrow(clotureSchema, request.body);

    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { ecoleId, active: true },
      select: { id: true, libelle: true, dateDebut: true, dateFin: true, active: true, clotureeLe: true },
    });
    if (!annee) {
      throw new AppError(409, 'AUCUNE_ANNEE_ACTIVE', 'Aucune année scolaire active à clôturer.');
    }
    if (annee.clotureeLe) {
      throw new AppError(409, 'ANNEE_DEJA_CLOTUREE', 'L’année active est déjà clôturée.');
    }

    const [classes, inscriptions, periodes, existante] = await Promise.all([
      app.prisma.classe.findMany({
        where: { ecoleId, anneeScolaireId: annee.id },
        orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
        select: {
          id: true,
          nom: true,
          niveauId: true,
          serieId: true,
          capacite: true,
          profPrincipalId: true,
          niveau: { select: { ordre: true } },
          classeMatieres: { select: { matiereId: true, enseignantId: true, coefficient: true, ordre: true } },
          fraisScolaires: {
            select: {
              montantInscription: true,
              montantScolarite: true,
              echeances: { select: { libelle: true, montant: true, ordre: true, dateLimite: true } },
            },
          },
        },
      }),
      app.prisma.inscription.findMany({
        where: { ecoleId, anneeScolaireId: annee.id, statut: 'actif' },
        select: { id: true, eleveId: true, classeId: true },
      }),
      app.prisma.periode.findMany({
        where: { ecoleId, anneeScolaireId: annee.id },
        orderBy: { ordre: 'asc' },
        select: { nom: true, type: true, ordre: true, dateDebut: true, dateFin: true, dateLimiteSaisie: true, coefficient: true },
      }),
      app.prisma.anneeScolaire.findFirst({
        where: { ecoleId, libelle: input.anneeSuivante.libelle },
        select: { id: true },
      }),
    ]);
    if (existante) {
      throw new AppError(409, 'ANNEE_EXISTANTE', `Une année « ${input.anneeSuivante.libelle} » existe déjà.`);
    }

    const inscriptionsParId = new Map(inscriptions.map((i) => [i.id, i]));
    const classesParId = new Map(classes.map((c) => [c.id, c]));
    for (const [index, decision] of input.eleves.entries()) {
      if (!inscriptionsParId.has(decision.inscriptionId)) {
        throw new AppError(
          400,
          'INSCRIPTION_INVALIDE',
          `Élève n° ${index + 1} : l’inscription n’est pas active sur l’année ${annee.libelle}.`,
          { index, inscriptionId: decision.inscriptionId },
        );
      }
      if (decision.reinscrire && decision.classeCibleId && !classesParId.has(decision.classeCibleId)) {
        throw new AppError(
          400,
          'CLASSE_INVALIDE',
          `Élève n° ${index + 1} : la classe de réinscription n’appartient pas à l’année ${annee.libelle}.`,
          { index, classeCibleId: decision.classeCibleId },
        );
      }
    }

    const nouvellesPeriodes =
      input.periodes?.map((p) => ({
        nom: p.nom,
        type: p.type,
        ordre: p.ordre,
        dateDebut: p.dateDebut ? dateOu(p.dateDebut) : null,
        dateFin: p.dateFin ? dateOu(p.dateFin) : null,
        dateLimiteSaisie: p.dateLimiteSaisie ? new Date(p.dateLimiteSaisie) : null,
        coefficient: p.coefficient ?? 1,
        verrouillee: p.verrouillee ?? false,
      })) ??
      periodes.map((p) => ({
        nom: p.nom,
        type: p.type,
        ordre: p.ordre,
        dateDebut: p.dateDebut ? decalerDateUnAn(p.dateDebut) : null,
        dateFin: p.dateFin ? decalerDateUnAn(p.dateFin) : null,
        dateLimiteSaisie: p.dateLimiteSaisie ? decalerDateUnAn(p.dateLimiteSaisie) : null,
        coefficient: p.coefficient,
        verrouillee: false,
      }));

    const dateDebutSuivante = dateOu(input.anneeSuivante.dateDebut);
    const dateFinSuivante = dateOu(input.anneeSuivante.dateFin);
    const maintenant = new Date();

    let resultat: { nouvelleAnneeId: string; reinscrits: number; nonReinscrits: number; classesClonnees: number };
    try {
      resultat = await app.prisma.$transaction(
        async (tx) => {
          const etat = await tx.anneeScolaire.findUnique({
            where: { id: annee.id },
            select: { active: true, clotureeLe: true },
          });
          if (!etat?.active || etat.clotureeLe) {
            throw new AppError(409, 'ANNEE_DEJA_CLOTUREE', 'L’année a été clôturée entre-temps. Rechargez la page.');
          }

          const nouvelleAnnee = await tx.anneeScolaire.create({
            data: {
              ecoleId,
              libelle: input.anneeSuivante.libelle,
              dateDebut: dateDebutSuivante,
              dateFin: dateFinSuivante,
              active: true,
            },
            select: { id: true },
          });
          await tx.anneeScolaire.update({
            where: { id: annee.id },
            data: { active: false, clotureeLe: maintenant },
          });

          // Classes clonées avec leurs matières, frais et échéances (dates +1 an)
          const mapClasses = new Map<string, string>();
          for (const classe of classes) {
            const clone = await tx.classe.create({
              data: {
                ecoleId,
                anneeScolaireId: nouvelleAnnee.id,
                niveauId: classe.niveauId,
                serieId: classe.serieId,
                nom: classe.nom,
                capacite: classe.capacite,
                profPrincipalId: classe.profPrincipalId,
              },
              select: { id: true },
            });
            mapClasses.set(classe.id, clone.id);
            if (classe.classeMatieres.length > 0) {
              await tx.classeMatiere.createMany({
                data: classe.classeMatieres.map((cm) => ({
                  ecoleId,
                  classeId: clone.id,
                  matiereId: cm.matiereId,
                  enseignantId: cm.enseignantId,
                  coefficient: cm.coefficient,
                  ordre: cm.ordre,
                })),
              });
            }
            for (const frais of classe.fraisScolaires) {
              await tx.fraisScolaire.create({
                data: {
                  ecoleId,
                  classeId: clone.id,
                  anneeScolaireId: nouvelleAnnee.id,
                  montantInscription: frais.montantInscription,
                  montantScolarite: frais.montantScolarite,
                  echeances: {
                    create: frais.echeances.map((e) => ({
                      ecoleId,
                      libelle: e.libelle,
                      montant: e.montant,
                      ordre: e.ordre,
                      dateLimite: decalerDateUnAn(e.dateLimite),
                    })),
                  },
                },
              });
            }
          }

          if (nouvellesPeriodes.length > 0) {
            await tx.periode.createMany({
              data: nouvellesPeriodes.map((p) => ({
                ...p,
                ecoleId,
                anneeScolaireId: nouvelleAnnee.id,
              })),
            });
          }

          // Décisions archivées et inscriptions de l'année suivante
          let reinscrits = 0;
          let nonReinscrits = 0;
          for (const decision of input.eleves) {
            const ins = inscriptionsParId.get(decision.inscriptionId)!;
            const classe = classesParId.get(ins.classeId)!;
            const terminal = classes.every((c) => c.niveau.ordre <= classe.niveau.ordre);
            const decisionEnregistree = decision.decision ?? null;
            const sortie = decision.reinscrire
              ? null
              : statutSortieCloture(decisionEnregistree, terminal);

            await tx.inscription.update({
              where: { id: ins.id },
              data: {
                ...(decision.decision !== undefined ? { decisionFinAnnee: decisionEnregistree } : {}),
                ...(sortie
                  ? {
                      statut: sortie,
                      dateSortie: annee.dateFin,
                      motif:
                        sortie === 'diplome'
                          ? 'Fin de cycle — diplômé'
                          : 'Exclusion prononcée en conseil de fin d’année',
                    }
                  : {}),
              },
            });

            if (decision.reinscrire && decision.classeCibleId) {
              const nouvelleClasseId = mapClasses.get(decision.classeCibleId)!;
              await tx.inscription.create({
                data: {
                  ecoleId,
                  eleveId: ins.eleveId,
                  anneeScolaireId: nouvelleAnnee.id,
                  classeId: nouvelleClasseId,
                  statut: 'actif',
                  dateEntree: dateDebutSuivante,
                },
              });
              reinscrits += 1;
            } else {
              nonReinscrits += 1;
            }
          }

          return {
            nouvelleAnneeId: nouvelleAnnee.id,
            reinscrits,
            nonReinscrits,
            classesClonnees: classes.length,
          };
        },
        { timeout: 60_000, maxWait: 10_000 },
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new AppError(409, 'ANNEE_EXISTANTE', `Une année « ${input.anneeSuivante.libelle} » existe déjà.`);
      }
      throw error;
    }

    await journaliser(app, {
      action: 'annee.cloturer',
      entite: 'AnneeScolaire',
      entiteId: annee.id,
      avant: { libelle: annee.libelle, active: true },
      apres: {
        libelle: annee.libelle,
        active: false,
        clotureeLe: maintenant.toISOString(),
        anneeSuivante: {
          id: resultat.nouvelleAnneeId,
          libelle: input.anneeSuivante.libelle,
          dateDebut: input.anneeSuivante.dateDebut,
          dateFin: input.anneeSuivante.dateFin,
        },
        classesClonnees: resultat.classesClonnees,
        periodesCreees: nouvellesPeriodes.length,
        reinscrits: resultat.reinscrits,
        nonReinscrits: resultat.nonReinscrits,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send({
      anneeCloturee: { id: annee.id, libelle: annee.libelle },
      anneeSuivante: {
        id: resultat.nouvelleAnneeId,
        libelle: input.anneeSuivante.libelle,
        dateDebut: input.anneeSuivante.dateDebut,
        dateFin: input.anneeSuivante.dateFin,
      },
      classesClonnees: resultat.classesClonnees,
      periodesCreees: nouvellesPeriodes.length,
      reinscrits: resultat.reinscrits,
      nonReinscrits: resultat.nonReinscrits,
    });
  });
}
