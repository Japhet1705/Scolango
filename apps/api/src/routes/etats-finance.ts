/**
 * Routes États financiers (P6.5 — lot 1) : seuil de recouvrement (« élèves
 * n'ayant pas atteint un montant »), état des frais d'inscription, bilan des
 * écolages par cycle et journal de caisse du jour.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  caisseQuerySchema,
  can,
  etatsFinanceQuerySchema,
  etatsSousSeuilQuerySchema,
  montantDu,
  montantFacture,
  tauxRecouvrement,
  totalPaye,
  type FraisEleve,
} from '@scolango/domain';
import { forbidden, notFound } from '../lib/errors.js';
import { parseOrThrow } from '../lib/validation.js';

const dateOu = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const aujourdHui = (): string => new Date().toISOString().slice(0, 10);
const enNombre = (valeur: unknown): number => Number(valeur ?? 0);
const arrondi2 = (valeur: number): number => Math.round((valeur + Number.EPSILON) * 100) / 100;

interface RemiseBrute {
  type: 'montant' | 'pourcentage';
  valeur: number;
  actif: boolean;
}

/** Accès réservé au personnel (les comptes parent / élève n'ont pas les états). */
async function personnelFinance(request: FastifyRequest): Promise<void> {
  const utilisateur = request.authUser;
  if (!utilisateur) throw forbidden();
  if (utilisateur.role === 'parent' || utilisateur.role === 'eleve' || !can(utilisateur.role, 'finance.lire')) {
    throw forbidden('Accès réservé au personnel de l’établissement.');
  }
}

interface AnneeActive {
  id: string;
  libelle: string;
}

async function chargerAnneeActive(app: FastifyInstance, ecoleId: string): Promise<AnneeActive | null> {
  return app.prisma.anneeScolaire.findFirst({
    where: { ecoleId, active: true },
    select: { id: true, libelle: true },
  });
}

async function chargerDevise(app: FastifyInstance, ecoleId: string): Promise<string> {
  const ecole = await app.prisma.ecole.findUnique({ where: { id: ecoleId }, select: { devise: true } });
  return ecole?.devise ?? 'XOF';
}

// ─── Lignes financières de l'année (par élève actif) ────────────────────────

interface LigneEtat {
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
  classe: { id: string; nom: string };
  niveau: { id: string; libelle: string; ordre: number };
  cycle: { id: string; libelle: string } | null;
  fraisInscription: number;
  fraisScolarite: number;
  remise: number;
  facture: number;
  montantDu: number;
  paye: number;
  solde: number;
  payeInscription: number;
  payeScolarite: number;
  tuteur: { nom: string; prenom: string; telephone: string | null; lien: string } | null;
}

async function chargerLignes(app: FastifyInstance, ecoleId: string, anneeId: string): Promise<LigneEtat[]> {
  const [inscriptions, frais, remises, paiements, tuteurs] = await Promise.all([
    app.prisma.inscription.findMany({
      where: { ecoleId, anneeScolaireId: anneeId, statut: 'actif' },
      orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
      select: {
        eleveId: true,
        classeId: true,
        classe: {
          select: {
            id: true,
            nom: true,
            niveau: {
              select: { id: true, libelle: true, ordre: true, cycle: { select: { id: true, libelle: true } } },
            },
          },
        },
        eleve: { select: { matricule: true, nom: true, prenom: true } },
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
      select: { eleveId: true, montant: true, statut: true, type: true },
    }),
    app.prisma.eleveTuteur.findMany({
      where: { eleve: { inscriptions: { some: { ecoleId, anneeScolaireId: anneeId, statut: 'actif' } } } },
      orderBy: [{ prioritaire: 'desc' }],
      select: {
        eleveId: true,
        tuteur: { select: { nom: true, prenom: true, telephone: true, lien: true } },
      },
    }),
  ]);

  const fraisParClasse = new Map(
    frais.map((f) => [
      f.classeId,
      { montantInscription: enNombre(f.montantInscription), montantScolarite: enNombre(f.montantScolarite) },
    ]),
  );
  const remisesParEleve = new Map<string, RemiseBrute[]>();
  for (const r of remises) {
    const liste = remisesParEleve.get(r.eleveId) ?? [];
    liste.push({ type: r.type as RemiseBrute['type'], valeur: enNombre(r.valeur), actif: true });
    remisesParEleve.set(r.eleveId, liste);
  }
  const paiementsParEleve = new Map<string, Array<{ montant: number; statut: 'valide' | 'annule' }>>();
  const payeParType = new Map<string, { inscription: number; scolarite: number }>();
  for (const p of paiements) {
    const montant = enNombre(p.montant);
    const liste = paiementsParEleve.get(p.eleveId) ?? [];
    liste.push({ montant, statut: 'valide' });
    paiementsParEleve.set(p.eleveId, liste);
    const parType = payeParType.get(p.eleveId) ?? { inscription: 0, scolarite: 0 };
    if (p.type === 'inscription') parType.inscription += montant;
    else if (p.type === 'scolarite') parType.scolarite += montant;
    payeParType.set(p.eleveId, parType);
  }
  const tuteurParEleve = new Map<string, LigneEtat['tuteur']>();
  for (const et of tuteurs) {
    if (!tuteurParEleve.has(et.eleveId)) tuteurParEleve.set(et.eleveId, et.tuteur);
  }

  return inscriptions.map((ins) => {
    const f = fraisParClasse.get(ins.classeId);
    const fraisEleve: FraisEleve = {
      montantInscription: f?.montantInscription ?? 0,
      montantScolarite: f?.montantScolarite ?? 0,
      remises: remisesParEleve.get(ins.eleveId) ?? [],
    };
    const facture = montantFacture(fraisEleve);
    const du = montantDu(fraisEleve);
    const paye = totalPaye(paiementsParEleve.get(ins.eleveId) ?? []);
    const parType = payeParType.get(ins.eleveId) ?? { inscription: 0, scolarite: 0 };
    return {
      eleveId: ins.eleveId,
      matricule: ins.eleve.matricule,
      nom: ins.eleve.nom,
      prenom: ins.eleve.prenom,
      classe: { id: ins.classe.id, nom: ins.classe.nom },
      niveau: { id: ins.classe.niveau.id, libelle: ins.classe.niveau.libelle, ordre: ins.classe.niveau.ordre },
      cycle: ins.classe.niveau.cycle,
      fraisInscription: fraisEleve.montantInscription,
      fraisScolarite: fraisEleve.montantScolarite,
      remise: facture - du,
      facture,
      montantDu: du,
      paye,
      solde: du - paye,
      payeInscription: parType.inscription,
      payeScolarite: parType.scolarite,
      tuteur: tuteurParEleve.get(ins.eleveId) ?? null,
    };
  });
}

function filtrerLignes(
  lignes: readonly LigneEtat[],
  filtre: { classeId?: string; cycleId?: string },
): LigneEtat[] {
  return lignes.filter(
    (l) =>
      (!filtre.classeId || l.classe.id === filtre.classeId) &&
      (!filtre.cycleId || l.cycle?.id === filtre.cycleId),
  );
}

// ─── Routes ─────────────────────────────────────────────────────────────────

export async function etatsFinanceRoutes(app: FastifyInstance): Promise<void> {
  // Seuil de recouvrement : élèves dont le payé est inférieur à un montant (ou un %)
  app.get('/sous-seuil', { preHandler: [app.requirePermission('finance.lire'), personnelFinance] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(etatsSousSeuilQuerySchema, request.query);
    const [annee, devise] = await Promise.all([
      chargerAnneeActive(app, auth.ecoleId),
      chargerDevise(app, auth.ecoleId),
    ]);
    if (!annee) throw notFound('Aucune année scolaire active.');

    const lignes = filtrerLignes(await chargerLignes(app, auth.ecoleId, annee.id), query);
    const mode = query.mode ?? 'pourcentage';
    const seuil = query.seuil ?? (mode === 'pourcentage' ? 50 : 0);

    const data = lignes
      .map((l) => {
        const pourcentage =
          l.montantDu > 0 ? arrondi2(Math.max(0, Math.min(100, (l.paye / l.montantDu) * 100))) : 100;
        return {
          eleveId: l.eleveId,
          matricule: l.matricule,
          nom: l.nom,
          prenom: l.prenom,
          classe: l.classe,
          cycle: l.cycle,
          montantDu: l.montantDu,
          paye: l.paye,
          reste: Math.max(0, l.solde),
          pourcentage,
          tuteur: l.tuteur,
        };
      })
      .filter((l) => (mode === 'pourcentage' ? l.pourcentage < seuil : l.paye < seuil))
      .sort(
        (a, b) =>
          a.pourcentage - b.pourcentage ||
          a.nom.localeCompare(b.nom, 'fr') ||
          a.prenom.localeCompare(b.prenom, 'fr'),
      );

    return {
      annee: { id: annee.id, libelle: annee.libelle },
      devise,
      mode,
      seuil,
      effectif: lignes.length,
      nbSousSeuil: data.length,
      montantDuTotal: arrondi2(data.reduce((s, l) => s + l.montantDu, 0)),
      payeTotal: arrondi2(data.reduce((s, l) => s + l.paye, 0)),
      resteTotal: arrondi2(data.reduce((s, l) => s + l.reste, 0)),
      data,
    };
  });

  // État des frais d'inscription : dû / encaissé / reste par classe
  app.get('/inscriptions', { preHandler: [app.requirePermission('finance.lire'), personnelFinance] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(etatsFinanceQuerySchema, request.query);
    const [annee, devise] = await Promise.all([
      chargerAnneeActive(app, auth.ecoleId),
      chargerDevise(app, auth.ecoleId),
    ]);
    if (!annee) throw notFound('Aucune année scolaire active.');

    const lignes = filtrerLignes(await chargerLignes(app, auth.ecoleId, annee.id), query);
    const parClasse = new Map<
      string,
      {
        classeId: string;
        classe: string;
        cycle: { id: string; libelle: string } | null;
        niveau: { id: string; libelle: string; ordre: number };
        effectif: number;
        du: number;
        encaisse: number;
      }
    >();
    for (const l of lignes) {
      const entree = parClasse.get(l.classe.id) ?? {
        classeId: l.classe.id,
        classe: l.classe.nom,
        cycle: l.cycle,
        niveau: l.niveau,
        effectif: 0,
        du: 0,
        encaisse: 0,
      };
      entree.effectif += 1;
      entree.du += l.fraisInscription;
      entree.encaisse += l.payeInscription;
      parClasse.set(l.classe.id, entree);
    }
    const classes = [...parClasse.values()]
      .sort((a, b) => a.niveau.ordre - b.niveau.ordre || a.classe.localeCompare(b.classe, 'fr'))
      .map((c) => ({
        classeId: c.classeId,
        classe: c.classe,
        cycle: c.cycle,
        effectif: c.effectif,
        du: arrondi2(c.du),
        encaisse: arrondi2(c.encaisse),
        reste: arrondi2(Math.max(0, c.du - c.encaisse)),
        taux: tauxRecouvrement(c.du, c.encaisse),
      }));
    const duTotal = arrondi2(lignes.reduce((s, l) => s + l.fraisInscription, 0));
    const encaisseTotal = arrondi2(lignes.reduce((s, l) => s + l.payeInscription, 0));
    return {
      annee: { id: annee.id, libelle: annee.libelle },
      devise,
      classes,
      total: {
        effectif: lignes.length,
        du: duTotal,
        encaisse: encaisseTotal,
        reste: arrondi2(Math.max(0, duTotal - encaisseTotal)),
        taux: tauxRecouvrement(duTotal, encaisseTotal),
      },
    };
  });

  // Bilan des écolages par cycle → niveau → classe
  app.get('/par-cycle', { preHandler: [app.requirePermission('finance.lire'), personnelFinance] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(etatsFinanceQuerySchema, request.query);
    const [annee, devise] = await Promise.all([
      chargerAnneeActive(app, auth.ecoleId),
      chargerDevise(app, auth.ecoleId),
    ]);
    if (!annee) throw notFound('Aucune année scolaire active.');

    const lignes = filtrerLignes(await chargerLignes(app, auth.ecoleId, annee.id), query);
    interface Totaux {
      facture: number;
      remise: number;
      montantDu: number;
      encaisse: number;
      reste: number;
    }
    interface ClasseBilan extends Totaux {
      classeId: string;
      nom: string;
      effectif: number;
    }
    interface NiveauBilan extends Totaux {
      niveauId: string;
      libelle: string;
      ordre: number;
      classes: ClasseBilan[];
    }
    interface CycleBilan extends Totaux {
      cycleId: string;
      libelle: string;
      ordre: number;
      niveaux: NiveauBilan[];
    }
    const vider = (): Totaux => ({ facture: 0, remise: 0, montantDu: 0, encaisse: 0, reste: 0 });
    const ajouter = (t: Totaux, l: LigneEtat) => {
      t.facture += l.facture;
      t.remise += l.remise;
      t.montantDu += l.montantDu;
      t.encaisse += l.paye;
      t.reste += Math.max(0, l.solde);
    };

    const parCycle = new Map<string, CycleBilan>();
    const parNiveau = new Map<string, NiveauBilan>();
    const parClasse = new Map<string, ClasseBilan>();
    for (const l of lignes) {
      const cycleId = l.cycle?.id ?? '__sans_cycle__';
      let cycle = parCycle.get(cycleId);
      if (!cycle) {
        cycle = {
          cycleId,
          libelle: l.cycle?.libelle ?? 'Sans cycle',
          ordre: Number.MAX_SAFE_INTEGER,
          ...vider(),
          niveaux: [],
        };
        parCycle.set(cycleId, cycle);
      }
      cycle.ordre = Math.min(cycle.ordre, l.niveau.ordre);
      let niveau = parNiveau.get(l.niveau.id);
      if (!niveau) {
        niveau = { niveauId: l.niveau.id, libelle: l.niveau.libelle, ordre: l.niveau.ordre, ...vider(), classes: [] };
        parNiveau.set(l.niveau.id, niveau);
        cycle.niveaux.push(niveau);
      }
      let classe = parClasse.get(l.classe.id);
      if (!classe) {
        classe = { classeId: l.classe.id, nom: l.classe.nom, effectif: 0, ...vider() };
        parClasse.set(l.classe.id, classe);
        niveau.classes.push(classe);
      }
      classe.effectif += 1;
      for (const t of [classe, niveau, cycle]) ajouter(t, l);
    }

    const arrondir = <T extends Totaux>(t: T): T & { taux: number | null } => {
      const arrondi = {
        ...t,
        facture: arrondi2(t.facture),
        remise: arrondi2(t.remise),
        montantDu: arrondi2(t.montantDu),
        encaisse: arrondi2(t.encaisse),
        reste: arrondi2(t.reste),
        taux: tauxRecouvrement(t.montantDu, t.encaisse),
      };
      return arrondi;
    };

    const cycles = [...parCycle.values()]
      .sort((a, b) => a.ordre - b.ordre || a.libelle.localeCompare(b.libelle, 'fr'))
      .map((cycle) => ({
        ...arrondir(cycle),
        niveaux: [...cycle.niveaux]
          .sort((a, b) => a.ordre - b.ordre || a.libelle.localeCompare(b.libelle, 'fr'))
          .map((niveau) => ({
            ...arrondir(niveau),
            classes: [...niveau.classes]
              .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
              .map((classe) => arrondir(classe)),
          })),
      }));

    const total = vider();
    for (const l of lignes) ajouter(total, l);
    return {
      annee: { id: annee.id, libelle: annee.libelle },
      devise,
      cycles,
      total: {
        ...arrondir(total),
        effectif: lignes.length,
        taux: tauxRecouvrement(total.montantDu, total.encaisse),
      },
    };
  });

  // Journal de caisse d'une journée : encaissements et annulations par mode
  app.get('/caisse', { preHandler: [app.requirePermission('finance.lire'), personnelFinance] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(caisseQuerySchema, request.query);
    const date = query.date ?? aujourdHui();
    const [annee, devise] = await Promise.all([
      chargerAnneeActive(app, auth.ecoleId),
      chargerDevise(app, auth.ecoleId),
    ]);

    const paiements = await app.prisma.paiement.findMany({
      where: {
        ecoleId: auth.ecoleId,
        datePaiement: dateOu(date),
        ...(annee ? { anneeScolaireId: annee.id } : {}),
      },
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true,
        recuNumero: true,
        montant: true,
        type: true,
        mode: true,
        statut: true,
        motifAnnulation: true,
        createdAt: true,
        eleve: {
          select: {
            nom: true,
            prenom: true,
            matricule: true,
            inscriptions: {
              ...(annee ? { where: { anneeScolaireId: annee.id } } : {}),
              orderBy: { dateEntree: 'desc' as const },
              take: 1,
              select: { classe: { select: { nom: true } } },
            },
          },
        },
      },
    });

    let nbEncaisse = 0;
    let montantEncaisse = 0;
    let nbAnnules = 0;
    let montantAnnule = 0;
    const parMode = new Map<
      string,
      { mode: string; nbEncaisse: number; montantEncaisse: number; nbAnnules: number; montantAnnule: number }
    >();
    for (const p of paiements) {
      const montant = enNombre(p.montant);
      const ligne = parMode.get(p.mode) ?? {
        mode: p.mode,
        nbEncaisse: 0,
        montantEncaisse: 0,
        nbAnnules: 0,
        montantAnnule: 0,
      };
      if (p.statut === 'valide') {
        nbEncaisse += 1;
        montantEncaisse += montant;
        ligne.nbEncaisse += 1;
        ligne.montantEncaisse += montant;
      } else {
        nbAnnules += 1;
        montantAnnule += montant;
        ligne.nbAnnules += 1;
        ligne.montantAnnule += montant;
      }
      parMode.set(p.mode, ligne);
    }

    return {
      date,
      annee: annee ? { id: annee.id, libelle: annee.libelle } : null,
      devise,
      encaissements: { nb: nbEncaisse, montant: arrondi2(montantEncaisse) },
      annulations: { nb: nbAnnules, montant: arrondi2(montantAnnule) },
      net: arrondi2(montantEncaisse - montantAnnule),
      parMode: [...parMode.values()]
        .map((m) => ({
          ...m,
          montantEncaisse: arrondi2(m.montantEncaisse),
          montantAnnule: arrondi2(m.montantAnnule),
          net: arrondi2(m.montantEncaisse - m.montantAnnule),
        }))
        .sort((a, b) => b.montantEncaisse - a.montantEncaisse),
      journal: paiements.map((p) => ({
        id: p.id,
        heure: p.createdAt.toISOString(),
        recuNumero: p.recuNumero,
        eleve: { nom: p.eleve.nom, prenom: p.eleve.prenom, matricule: p.eleve.matricule },
        classe: p.eleve.inscriptions[0]?.classe.nom ?? null,
        type: p.type,
        mode: p.mode,
        montant: enNombre(p.montant),
        statut: p.statut,
        motifAnnulation: p.motifAnnulation,
      })),
    };
  });
}
