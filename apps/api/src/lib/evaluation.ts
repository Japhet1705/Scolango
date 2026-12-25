/**
 * Construction des bulletins et statistiques d'une classe pour une période.
 *
 * Tous les calculs (moyenne par matière, moyenne générale pondérée, rangs avec
 * ex-aequo, mention) passent par le moteur du domaine `@scolango/domain`.
 */
import type { FastifyInstance } from 'fastify';
import {
  arrondi2,
  calculerClassement,
  calculerMoyenneGenerale,
  calculerMoyenneMatiere,
  calculerRang,
  lireParametres,
  mention,
  NOTE_TYPES,
  seuilsMentions,
  type TypeNote,
} from '@scolango/domain';
import { badRequest, notFound } from './errors.js';

export interface NoteBulletin {
  id: string;
  type: TypeNote;
  valeur: number;
  dateEvaluation: string | null;
}

export interface MatiereBulletin {
  classeMatiereId: string;
  matiereId: string;
  code: string;
  nom: string;
  coefficient: number;
  enseignant: string | null;
  notes: NoteBulletin[];
  moyenneDevoirs: number | null;
  moyenneCompositions: number | null;
  moyenne: number | null;
  points: number | null;
  nombreNotes: number;
  rang: number | null;
  appreciation: string | null;
}

export interface EleveBulletin {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  sexe: string;
  dateNaissance: string;
  statut: string;
  matieres: MatiereBulletin[];
  totalCoefficients: number;
  totalPoints: number;
  moyenneGenerale: number | null;
  rang: number | null;
  effectifClasse: number;
  effectifEvalues: number;
  mention: string | null;
  appreciationGenerale: string | null;
  absences: { total: number; justifiees: number; retards: number };
}

export interface StatistiquesMatiere {
  classeMatiereId: string;
  moyenne: number | null;
  min: number | null;
  max: number | null;
  tauxReussite: number | null;
}

export interface BulletinsClasse {
  ecole: {
    id: string;
    nom: string;
    adresse: string | null;
    ville: string | null;
    pays: string;
    telephone: string | null;
    email: string | null;
    logoPath: string | null;
    signaturePath: string | null;
    cachetPath: string | null;
  };
  annee: { id: string; libelle: string };
  periode: {
    id: string;
    nom: string;
    type: string;
    ordre: number;
    dateDebut: string | null;
    dateFin: string | null;
    dateLimiteSaisie: string | null;
    dateConseil: string | null;
    verrouillee: boolean;
  };
  classe: { id: string; nom: string; niveau: string; serie: string | null; effectif: number };
  matieres: Array<{
    classeMatiereId: string;
    code: string;
    nom: string;
    coefficient: number;
    enseignant: string | null;
  }>;
  eleves: EleveBulletin[];
  statistiques: {
    moyenneClasse: number | null;
    min: number | null;
    max: number | null;
    tauxReussite: number | null;
    parMatiere: StatistiquesMatiere[];
  };
}

function statistiquesDe(valeurs: readonly number[]): {
  moyenne: number | null;
  min: number | null;
  max: number | null;
  tauxReussite: number | null;
} {
  if (valeurs.length === 0) return { moyenne: null, min: null, max: null, tauxReussite: null };
  const somme = valeurs.reduce((total, v) => total + v, 0);
  return {
    moyenne: arrondi2(somme / valeurs.length),
    min: Math.min(...valeurs),
    max: Math.max(...valeurs),
    tauxReussite: Math.round((valeurs.filter((v) => v >= 10).length / valeurs.length) * 1000) / 10,
  };
}

const dateIso = (valeur: Date | null): string | null =>
  valeur ? valeur.toISOString().slice(0, 10) : null;

export async function construireBulletinsClasse(
  app: FastifyInstance,
  ecoleId: string,
  classeId: string,
  periodeId: string,
): Promise<BulletinsClasse> {
  const [ecole, classe, periode] = await Promise.all([
    app.prisma.ecole.findUnique({
      where: { id: ecoleId },
      select: { id: true, nom: true, adresse: true, ville: true, pays: true, telephone: true, email: true, logoPath: true, signaturePath: true, cachetPath: true, parametres: true },
    }),
    app.prisma.classe.findFirst({
      where: { id: classeId, ecoleId },
      select: {
        id: true,
        nom: true,
        anneeScolaireId: true,
        anneeScolaire: { select: { id: true, libelle: true } },
        niveau: { select: { libelle: true } },
        serie: { select: { code: true } },
      },
    }),
    app.prisma.periode.findFirst({
      where: { id: periodeId, ecoleId },
      select: {
        id: true,
        nom: true,
        type: true,
        ordre: true,
        anneeScolaireId: true,
        dateDebut: true,
        dateFin: true,
        dateLimiteSaisie: true,
        dateConseil: true,
        verrouillee: true,
      },
    }),
  ]);
  if (!ecole) throw notFound('École introuvable.');
  if (!classe) throw notFound('Classe introuvable.');
  if (!periode) throw notFound('Période introuvable.');
  if (periode.anneeScolaireId !== classe.anneeScolaireId) {
    throw badRequest('PERIODE_HORS_ANNEE', 'Cette période n’appartient pas à l’année scolaire de la classe.');
  }

  // Paramètres de l'établissement : barème des mentions et pondération de la moyenne
  const parametres = lireParametres(ecole.parametres);
  const seuilsMentionsEcole = seuilsMentions(parametres);

  const [classeMatieres, inscriptions, appreciations, presences] = await Promise.all([
    app.prisma.classeMatiere.findMany({
      where: { classeId: classe.id, ecoleId },
      orderBy: { ordre: 'asc' },
      select: {
        id: true,
        coefficient: true,
        matiere: { select: { id: true, code: true, nom: true } },
        enseignant: { select: { nom: true, prenom: true } },
      },
    }),
    app.prisma.inscription.findMany({
      where: { ecoleId, classeId: classe.id, anneeScolaireId: classe.anneeScolaireId },
      orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
      select: {
        statut: true,
        eleve: {
          select: {
            id: true,
            matricule: true,
            nom: true,
            prenom: true,
            sexe: true,
            dateNaissance: true,
          },
        },
      },
    }),
    app.prisma.appreciation.findMany({
      where: { ecoleId, periodeId: periode.id },
      select: { eleveId: true, classeMatiereId: true, texte: true },
    }),
    app.prisma.presence.findMany({
      where: {
        ecoleId,
        ...(periode.dateDebut && periode.dateFin
          ? { date: { gte: periode.dateDebut, lte: periode.dateFin } }
          : {}),
        statut: { in: ['absent', 'retard'] },
      },
      select: { eleveId: true, statut: true, justifie: true },
    }),
  ]);

  const cmIds = classeMatieres.map((cm) => cm.id);
  const eleveIds = inscriptions.map((i) => i.eleve.id);
  const notes =
    eleveIds.length > 0 && cmIds.length > 0
      ? await app.prisma.note.findMany({
          where: { ecoleId, periodeId: periode.id, classeMatiereId: { in: cmIds }, eleveId: { in: eleveIds } },
          select: {
            id: true,
            eleveId: true,
            classeMatiereId: true,
            type: true,
            valeur: true,
            dateEvaluation: true,
          },
        })
      : [];

  const ordreType = (type: TypeNote) => NOTE_TYPES.indexOf(type);
  const notesParCle = new Map<string, NoteBulletin[]>();
  for (const note of notes) {
    const cle = `${note.eleveId}|${note.classeMatiereId}`;
    const liste = notesParCle.get(cle) ?? [];
    liste.push({
      id: note.id,
      type: note.type as TypeNote,
      valeur: Number(note.valeur),
      dateEvaluation: dateIso(note.dateEvaluation),
    });
    notesParCle.set(cle, liste);
  }
  for (const liste of notesParCle.values()) {
    liste.sort(
      (a, b) =>
        ordreType(a.type) - ordreType(b.type) ||
        (a.dateEvaluation ?? '').localeCompare(b.dateEvaluation ?? ''),
    );
  }

  const appreciationMatiere = new Map<string, string>();
  const appreciationGenerale = new Map<string, string>();
  for (const appreciation of appreciations) {
    if (appreciation.classeMatiereId) {
      appreciationMatiere.set(`${appreciation.eleveId}|${appreciation.classeMatiereId}`, appreciation.texte);
    } else {
      appreciationGenerale.set(appreciation.eleveId, appreciation.texte);
    }
  }

  const absencesParEleve = new Map<string, { total: number; justifiees: number; retards: number }>();
  for (const presence of presences) {
    const compteur = absencesParEleve.get(presence.eleveId) ?? { total: 0, justifiees: 0, retards: 0 };
    if (presence.statut === 'absent') {
      compteur.total += 1;
      if (presence.justifie) compteur.justifiees += 1;
    } else {
      compteur.retards += 1;
    }
    absencesParEleve.set(presence.eleveId, compteur);
  }

  const effectifActif = inscriptions.filter((i) => i.statut === 'actif').length;

  interface EleveCalcule {
    inscription: (typeof inscriptions)[number];
    matieres: MatiereBulletin[];
    moyenneGenerale: number | null;
    totalCoefficients: number;
    totalPoints: number;
  }

  const calcules: EleveCalcule[] = inscriptions.map((inscription) => {
    const matieres: MatiereBulletin[] = classeMatieres.map((cm) => {
      const notesMatiere = notesParCle.get(`${inscription.eleve.id}|${cm.id}`) ?? [];
      const brutes = notesMatiere.map((n) => ({ type: n.type, valeur: n.valeur }));
      const resultat = calculerMoyenneMatiere(brutes, parametres.notation);
      const detail = calculerMoyenneGenerale(
        [{ matiereId: cm.id, coefficient: cm.coefficient, notes: brutes }],
        parametres.notation,
      );
      return {
        classeMatiereId: cm.id,
        matiereId: cm.matiere.id,
        code: cm.matiere.code,
        nom: cm.matiere.nom,
        coefficient: cm.coefficient,
        enseignant: cm.enseignant ? `${cm.enseignant.prenom} ${cm.enseignant.nom}` : null,
        notes: notesMatiere,
        moyenneDevoirs: resultat?.moyenneDevoirs ?? null,
        moyenneCompositions: resultat?.moyenneCompositions ?? null,
        moyenne: resultat?.moyenne ?? null,
        points: detail.matieres[0]?.points ?? null,
        nombreNotes: resultat?.nombreNotes ?? 0,
        rang: null,
        appreciation: appreciationMatiere.get(`${inscription.eleve.id}|${cm.id}`) ?? null,
      };
    });

    const generale = calculerMoyenneGenerale(
      matieres.map((m) => ({
        matiereId: m.classeMatiereId,
        coefficient: m.coefficient,
        notes: m.notes.map((n) => ({ type: n.type, valeur: n.valeur })),
      })),
      parametres.notation,
    );

    return {
      inscription,
      matieres,
      moyenneGenerale: generale.moyenne,
      totalCoefficients: generale.totalCoefficients,
      totalPoints: generale.totalPoints,
    };
  });

  // Rang par matière (ex-aequo), puis rang général.
  for (const cm of classeMatieres) {
    const moyennes = calcules.map(
      (c) => c.matieres.find((m) => m.classeMatiereId === cm.id)?.moyenne ?? null,
    );
    for (const calcule of calcules) {
      const matiere = calcule.matieres.find((m) => m.classeMatiereId === cm.id);
      if (matiere && matiere.moyenne !== null) {
        matiere.rang = calculerRang(matiere.moyenne, moyennes);
      }
    }
  }

  const classement = calculerClassement(
    calcules.map((c) => ({ eleveId: c.inscription.eleve.id, moyenne: c.moyenneGenerale })),
  );
  const rangs = new Map(classement.map((r) => [r.eleveId, r.rang]));
  const evalues = calcules.filter((c) => c.moyenneGenerale !== null);

  const eleves: EleveBulletin[] = calcules.map((calcule) => {
    const eleve = calcule.inscription.eleve;
    return {
      id: eleve.id,
      matricule: eleve.matricule,
      nom: eleve.nom,
      prenom: eleve.prenom,
      sexe: eleve.sexe,
      dateNaissance: dateIso(eleve.dateNaissance) ?? '',
      statut: calcule.inscription.statut,
      matieres: calcule.matieres,
      totalCoefficients: calcule.totalCoefficients,
      totalPoints: calcule.totalPoints,
      moyenneGenerale: calcule.moyenneGenerale,
      rang: rangs.get(eleve.id) ?? null,
      effectifClasse: effectifActif,
      effectifEvalues: evalues.length,
      mention: calcule.moyenneGenerale !== null ? mention(calcule.moyenneGenerale, seuilsMentionsEcole) : null,
      appreciationGenerale: appreciationGenerale.get(eleve.id) ?? null,
      absences: absencesParEleve.get(eleve.id) ?? { total: 0, justifiees: 0, retards: 0 },
    };
  });

  const globales = statistiquesDe(
    evalues.map((c) => c.moyenneGenerale).filter((v): v is number => v !== null),
  );
  const parMatiere: StatistiquesMatiere[] = classeMatieres.map((cm) => ({
    classeMatiereId: cm.id,
    ...statistiquesDe(
      calcules
        .map((c) => c.matieres.find((m) => m.classeMatiereId === cm.id)?.moyenne ?? null)
        .filter((v): v is number => v !== null),
    ),
  }));

  return {
    ecole,
    annee: { id: classe.anneeScolaire.id, libelle: classe.anneeScolaire.libelle },
    periode: {
      id: periode.id,
      nom: periode.nom,
      type: periode.type,
      ordre: periode.ordre,
      dateDebut: dateIso(periode.dateDebut),
      dateFin: dateIso(periode.dateFin),
      dateLimiteSaisie: dateIso(periode.dateLimiteSaisie),
      dateConseil: dateIso(periode.dateConseil),
      verrouillee: periode.verrouillee,
    },
    classe: {
      id: classe.id,
      nom: classe.nom,
      niveau: classe.niveau.libelle,
      serie: classe.serie?.code ?? null,
      effectif: effectifActif,
    },
    matieres: classeMatieres.map((cm) => ({
      classeMatiereId: cm.id,
      code: cm.matiere.code,
      nom: cm.matiere.nom,
      coefficient: cm.coefficient,
      enseignant: cm.enseignant ? `${cm.enseignant.prenom} ${cm.enseignant.nom}` : null,
    })),
    eleves,
    statistiques: {
      moyenneClasse: globales.moyenne,
      min: globales.min,
      max: globales.max,
      tauxReussite: globales.tauxReussite,
      parMatiere,
    },
  };
}
