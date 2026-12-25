import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { arrondi2, decalerDateUnAn, nombreJoursOuvres } from '@scolango/domain';
import { createPrismaClient, type PrismaClient } from '@scolango/db';
import { buildApp } from './app.js';
import { env } from './env.js';

let app: FastifyInstance;
let prisma: PrismaClient;

const COOKIE = 'scolango_rt';

function extraireCookie(res: LightMyRequestResponse): string | null {
  const cookies = res.cookies as Array<{ name: string; value: string }> | undefined;
  return cookies?.find((c) => c.name === COOKIE)?.value ?? null;
}

async function connexion(email: string, password: string = env.DEMO_PASSWORD) {
  return app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
  });
}

async function jeton(email: string): Promise<string> {
  const enCache = jetons.get(email);
  if (enCache) return enCache;
  const res = await connexion(email);
  expect(res.statusCode).toBe(200);
  const body = res.json() as { accessToken: string };
  jetons.set(email, body.accessToken);
  return body.accessToken;
}

// Un jeton par compte et par exécution : évite de saturer la limite
// de 30 connexions/minute appliquée sur /api/auth/login.
const jetons = new Map<string, string>();

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

/** Supprime un élève créé par un test et ses dépendances (pas de suppression dure côté API). */
async function supprimerEleveTest(eleveId: string): Promise<void> {
  await prisma.inscription.deleteMany({ where: { eleveId } });
  const liens = await prisma.eleveTuteur.findMany({ where: { eleveId }, select: { tuteurId: true } });
  await prisma.eleveTuteur.deleteMany({ where: { eleveId } });
  await prisma.tuteur.deleteMany({ where: { id: { in: liens.map((l) => l.tuteurId) } } });
  await prisma.eleve.deleteMany({ where: { id: eleveId } });
}

beforeAll(async () => {
  prisma = createPrismaClient(process.env.DATABASE_URL ?? env.DATABASE_URL);
  app = await buildApp({ env, prisma, logger: false });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('GET /api/health', () => {
  it('répond ok avec la base joignable', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { status: string; db: string; version: string; demoMode: boolean };
    expect(body.status).toBe('ok');
    expect(body.db).toBe('up');
    expect(body.version).toBe('2.0.0');
    expect(body.demoMode).toBe(true);
  });
});

describe('POST /api/auth/login', () => {
  it('refuse un e-mail inconnu avec un message générique', async () => {
    const res = await connexion('inconnu@le-phare.ci');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: { code: 'IDENTIFIANTS_INCORRECTS' } });
  });

  it('refuse un mauvais mot de passe', async () => {
    const res = await connexion('admin@le-phare.ci', 'mauvais-mot-de-passe');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: { code: 'IDENTIFIANTS_INCORRECTS' } });
  });

  it('refuse une charge utile invalide avec le détail des champs', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'pas-un-email', password: 'court' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json() as { error: { code: string; details: unknown[] } };
    expect(body.error.code).toBe('VALIDATION');
    expect(Array.isArray(body.error.details)).toBe(true);
    expect(body.error.details.length).toBeGreaterThanOrEqual(2);
  });

  it('connecte un compte valide et pose le cookie de session', async () => {
    const res = await connexion('admin@le-phare.ci');
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      accessToken: string;
      expiresIn: number;
      user: { email: string; role: string; ecole: { nom: string } };
    };
    expect(body.accessToken.split('.')).toHaveLength(3);
    expect(body.expiresIn).toBe(env.ACCESS_TOKEN_TTL_SECONDS);
    expect(body.user).toMatchObject({
      email: 'admin@le-phare.ci',
      role: 'admin',
      ecole: { nom: 'Lycée Moderne Le Phare' },
    });
    const cookie = extraireCookie(res);
    expect(cookie).toBeTruthy();
    expect(res.headers['set-cookie']).toContain('HttpOnly');
  });
});

describe('GET /api/auth/me', () => {
  it('refuse sans jeton', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: { code: 'TOKEN_MANQUANT' } });
  });

  it('refuse un jeton invalide', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: 'Bearer jeton-bidon' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: { code: 'TOKEN_INVALIDE' } });
  });

  it('renvoie le profil du porteur du jeton', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/auth/me', headers: auth(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { user: { email: string; role: string; passwordHash?: string } };
    expect(body.user.email).toBe('secretaire@le-phare.ci');
    expect(body.user.role).toBe('secretaire');
    expect(body.user.passwordHash).toBeUndefined();
  });
});

describe('Session : refresh, rotation, logout', () => {
  it('renouvelle le jeton d’accès et révoque l’ancien cookie', async () => {
    const login = await connexion('directeur@le-phare.ci');
    const cookie1 = extraireCookie(login);
    expect(cookie1).toBeTruthy();

    const refresh1 = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      cookies: { [COOKIE]: cookie1! },
    });
    expect(refresh1.statusCode).toBe(200);
    const body1 = refresh1.json() as { accessToken: string; user: { email: string } };
    expect(body1.accessToken.split('.')).toHaveLength(3);
    expect(body1.user.email).toBe('directeur@le-phare.ci');
    const cookie2 = extraireCookie(refresh1);
    expect(cookie2).toBeTruthy();
    expect(cookie2).not.toBe(cookie1);

    // L'ancien cookie est révoqué : il ne peut plus servir.
    const rejeu = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      cookies: { [COOKIE]: cookie1! },
    });
    expect(rejeu.statusCode).toBe(401);
    expect(rejeu.json()).toMatchObject({ error: { code: 'SESSION_INVALIDE' } });

    // Le nouveau cookie fonctionne.
    const refresh2 = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      cookies: { [COOKIE]: cookie2! },
    });
    expect(refresh2.statusCode).toBe(200);
  });

  it('refuse le refresh sans cookie', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/refresh' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: { code: 'SESSION_ABSENTE' } });
  });

  it('déconnecte et invalide le cookie', async () => {
    const login = await connexion('comptable@le-phare.ci');
    const cookie = extraireCookie(login);
    const logout = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { [COOKIE]: cookie! },
    });
    expect(logout.statusCode).toBe(200);
    expect(logout.json()).toEqual({ ok: true });

    const refresh = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      cookies: { [COOKIE]: cookie! },
    });
    expect(refresh.statusCode).toBe(401);
  });
});

describe('Verrouillage après échecs répétés', () => {
  it('verrouille le compte 15 minutes après 5 échecs', async () => {
    const email = 'censeur@le-phare.ci';
    await prisma.utilisateur.updateMany({
      where: { email },
      data: { tentativesEchec: 0, verrouilleJusqua: null },
    });

    for (let i = 0; i < 5; i++) {
      const essai = await connexion(email, 'mauvais-mot-de-passe');
      expect(essai.statusCode).toBe(401);
    }

    const bloque = await connexion(email, env.DEMO_PASSWORD);
    expect(bloque.statusCode).toBe(429);
    expect(bloque.json()).toMatchObject({ error: { code: 'COMPTE_VERROUILLE' } });

    await prisma.utilisateur.updateMany({
      where: { email },
      data: { tentativesEchec: 0, verrouilleJusqua: null },
    });
  });
});

describe('Comptes de démonstration', () => {
  it('expose la liste quand DEMO_MODE est actif', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/demo-accounts' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { password: string; accounts: Array<{ email: string }> };
    expect(body.accounts.length).toBeGreaterThanOrEqual(7);
    expect(body.accounts.map((a) => a.email)).toContain('admin@le-phare.ci');
  });
});

describe('Contrôle d’accès par rôle (RBAC)', () => {
  it('un enseignant ne peut pas lister les utilisateurs', async () => {
    const token = await jeton('prof.maths@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/utilisateurs', headers: auth(token) });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: { code: 'ACCES_REFUSE' } });
  });

  it('un administrateur peut lister les utilisateurs', async () => {
    const token = await jeton('admin@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/utilisateurs', headers: auth(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: Array<{ email: string; passwordHash?: string }> };
    expect(body.data.length).toBeGreaterThanOrEqual(16);
    expect(body.data.every((u) => u.passwordHash === undefined)).toBe(true);
  });

  it('un parent n’accède ni à la liste des élèves ni au journal d’audit', async () => {
    const token = await jeton('parent1@le-phare.ci');
    const eleves = await app.inject({ method: 'GET', url: '/api/eleves', headers: auth(token) });
    expect(eleves.statusCode).toBe(403);
    const journal = await app.inject({ method: 'GET', url: '/api/journal', headers: auth(token) });
    expect(journal.statusCode).toBe(403);
  });

  it('un comptable peut consulter les classes mais pas écrire de notes', async () => {
    const token = await jeton('comptable@le-phare.ci');
    const classes = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(token) });
    expect(classes.statusCode).toBe(200);
    const dashboard = await app.inject({ method: 'GET', url: '/api/dashboard', headers: auth(token) });
    expect(dashboard.statusCode).toBe(200);
  });

  it('un surveillant peut lire les classes mais pas le journal d’audit', async () => {
    const token = await jeton('surveillant@le-phare.ci');
    const classes = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(token) });
    expect(classes.statusCode).toBe(200);
    const journal = await app.inject({ method: 'GET', url: '/api/journal', headers: auth(token) });
    expect(journal.statusCode).toBe(403);
    const utilisateurs = await app.inject({
      method: 'GET',
      url: '/api/utilisateurs',
      headers: auth(token),
    });
    expect(utilisateurs.statusCode).toBe(403);
  });
});

describe('GET /api/eleves', () => {
  it('pagine et liste les 32 élèves du seed', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const res = await app.inject({
      method: 'GET',
      url: '/api/eleves?page=1&pageSize=10',
      headers: auth(token),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: Array<{ matricule: string; classe: { nom: string } | null; tuteur: { nom: string } | null }>;
      pagination: { total: number; totalPages: number; page: number; pageSize: number };
    };
    expect(body.pagination).toEqual({ page: 1, pageSize: 10, total: 32, totalPages: 4 });
    expect(body.data).toHaveLength(10);
    expect(body.data[0]!.matricule).toMatch(/^MAT-25-\d{4}$/);
    expect(body.data[0]!.classe?.nom).toBeTruthy();
    expect(body.data[0]!.tuteur?.nom).toBeTruthy();
  });

  it('recherche par nom, prénom ou matricule', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const res = await app.inject({
      method: 'GET',
      url: '/api/eleves?search=kouadio',
      headers: auth(token),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: Array<{ nom: string; prenom: string }>; pagination: { total: number } };
    expect(body.pagination.total).toBeGreaterThanOrEqual(2);
    expect(body.data.every((e) => e.nom.toLowerCase().includes('kouadio'))).toBe(true);
  });

  it('filtre par classe', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const classes = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(token) });
    const classesBody = classes.json() as { data: Array<{ id: string; nom: string }> };
    const classe = classesBody.data.find((c) => c.nom === '6e A');
    expect(classe).toBeTruthy();

    const res = await app.inject({
      method: 'GET',
      url: `/api/eleves?classeId=${classe!.id}&pageSize=50`,
      headers: auth(token),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: Array<{ classe: { id: string; nom: string } }>; pagination: { total: number } };
    expect(body.pagination.total).toBe(8);
    expect(body.data.every((e) => e.classe.nom === '6e A')).toBe(true);
  });

  it('refuse une pagination hors limites', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const res = await app.inject({
      method: 'GET',
      url: '/api/eleves?pageSize=500',
      headers: auth(token),
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/eleves/:id', () => {
  it('renvoie le dossier complet avec la situation financière', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const liste = await app.inject({ method: 'GET', url: '/api/eleves?pageSize=1', headers: auth(token) });
    const premier = (liste.json() as { data: Array<{ id: string }> }).data[0]!;

    const res = await app.inject({
      method: 'GET',
      url: `/api/eleves/${premier.id}`,
      headers: auth(token),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      eleve: { id: string };
      inscriptions: Array<{ classe: { nom: string } }>;
      tuteurs: Array<{ tuteur: { nom: string } }>;
      finance: { facture: number; montantDu: number; paye: number; solde: number; statut: string };
    };
    expect(body.eleve.id).toBe(premier.id);
    expect(body.inscriptions.length).toBeGreaterThanOrEqual(1);
    expect(body.tuteurs.length).toBeGreaterThanOrEqual(1);
    expect(body.finance.facture).toBeGreaterThan(0);
    expect(body.finance.montantDu).toBeLessThanOrEqual(body.finance.facture);
    expect(body.finance.solde).toBe(body.finance.montantDu - body.finance.paye);
  });

  it('renvoie 404 pour un identifiant inconnu', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const res = await app.inject({
      method: 'GET',
      url: '/api/eleves/identifiant-inexistant',
      headers: auth(token),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'INTROUVABLE' } });
  });
});

describe('GET /api/classes', () => {
  it('renvoie les 4 classes avec matières, coefficients, enseignant et frais', async () => {
    const token = await jeton('admin@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: Array<{
        nom: string;
        effectif: number;
        profPrincipal: { nom: string } | null;
        matieres: Array<{ coefficient: number; matiere: { code: string }; enseignant: { nom: string } | null }>;
        frais: { montantScolarite: number; echeances: unknown[] } | null;
      }>;
    };
    expect(body.data.map((c) => c.nom)).toEqual(['6e A', '5e B', '2nde C', 'Tle D']);
    const sixieme = body.data[0]!;
    expect(sixieme.effectif).toBe(8);
    expect(sixieme.profPrincipal?.nom).toBeTruthy();
    expect(sixieme.matieres.length).toBe(8);
    expect(sixieme.matieres.every((m) => m.coefficient > 0 && m.enseignant)).toBe(true);
    expect(sixieme.frais?.montantScolarite).toBe(240_000);
    expect(sixieme.frais?.echeances).toHaveLength(3);
  });
});

describe('GET /api/dashboard', () => {
  it('agrège les indicateurs réels du seed', async () => {
    const token = await jeton('directeur@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/dashboard', headers: auth(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      ecole: { nom: string };
      annee: { libelle: string };
      kpis: { eleves: number; classes: number; enseignants: number; matieres: number; tauxRecouvrement: number; factureTotale: number; encaisse: number };
      effectifsParClasse: Array<{ nom: string; effectif: number }>;
      repartitionSexe: { filles: number; garcons: number };
      moyennesParPeriode: Array<{ nom: string; moyenne: number | null; effectif: number }>;
      dernieresInscriptions: unknown[];
      dernieresActivites: unknown[];
    };
    expect(body.ecole.nom).toBe('Lycée Moderne Le Phare');
    expect(body.annee.libelle).toBe('2025-2026');
    expect(body.kpis.eleves).toBe(32);
    expect(body.kpis.classes).toBe(4);
    expect(body.kpis.enseignants).toBe(8);
    expect(body.kpis.matieres).toBe(9);
    expect(body.kpis.factureTotale).toBeGreaterThan(0);
    expect(body.kpis.encaisse).toBeGreaterThan(0);
    expect(body.kpis.tauxRecouvrement).toBeGreaterThan(20);
    expect(body.kpis.tauxRecouvrement).toBeLessThanOrEqual(100);
    expect(body.effectifsParClasse).toHaveLength(4);
    expect(body.effectifsParClasse.every((c) => c.effectif === 8)).toBe(true);
    expect(body.repartitionSexe.filles + body.repartitionSexe.garcons).toBe(32);
    expect(body.moyennesParPeriode).toHaveLength(3);
    expect(body.moyennesParPeriode[0]!.moyenne).not.toBeNull();
    expect(body.moyennesParPeriode[0]!.effectif).toBe(32);
    expect(body.moyennesParPeriode[2]!.moyenne).toBeNull();
    expect(body.dernieresInscriptions.length).toBeGreaterThanOrEqual(1);
    expect(body.dernieresActivites.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Journal d’audit et routes inconnues', () => {
  it('enregistre les connexions dans le journal', async () => {
    await connexion('admin@le-phare.ci');
    const token = await jeton('admin@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/journal?pageSize=50', headers: auth(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: Array<{ action: string }>;
      pagination: { total: number };
    };
    expect(body.pagination.total).toBeGreaterThanOrEqual(5);
    expect(body.data.some((e) => e.action === 'auth.connexion')).toBe(true);
  });

  it('renvoie une erreur JSON normalisée pour une route inconnue', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/route-qui-nexiste-pas' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'ROUTE_INCONNUE' } });
  });
});

interface RefNiveau {
  id: string;
  libelle: string;
}
interface RefSerie {
  id: string;
  code: string;
  niveauId: string;
}
interface RefMatiere {
  id: string;
  code: string;
  nom: string;
}
interface RefEnseignant {
  id: string;
  nom: string;
  prenom: string;
}
interface RefAnnee {
  id: string;
  libelle: string;
  active: boolean;
}
interface Referentiel {
  niveaux: RefNiveau[];
  series: RefSerie[];
  matieres: RefMatiere[];
  enseignants: RefEnseignant[];
  annees: RefAnnee[];
}
interface ClasseListe {
  id: string;
  nom: string;
  effectif: number;
  matieres: Array<{ coefficient: number; matiere: { code: string } }>;
  frais: { montantInscription: number; montantScolarite: number } | null;
}
interface ClasseDetail {
  id: string;
  nom: string;
  capacite: number | null;
  niveau: { id: string };
  profPrincipal: { id: string } | null;
  matieres: Array<{
    coefficient: number;
    matiere: { id: string; code: string };
    enseignant: { id: string } | null;
  }>;
  frais: {
    montantInscription: number;
    montantScolarite: number;
    echeances: Array<{ id: string; libelle: string; montant: number; ordre: number }>;
  } | null;
}

async function chargerReferentiel(token: string): Promise<Referentiel> {
  const res = await app.inject({ method: 'GET', url: '/api/referentiel', headers: auth(token) });
  expect(res.statusCode).toBe(200);
  return res.json() as Referentiel;
}

describe('Référentiel, création de classe et inscription d’élève', () => {
  it('expose le référentiel aux rôles autorisés uniquement', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const ref = await chargerReferentiel(token);
    expect(ref.niveaux.length).toBeGreaterThanOrEqual(7);
    expect(ref.series.length).toBeGreaterThanOrEqual(1);
    expect(ref.matieres).toHaveLength(9);
    expect(ref.enseignants).toHaveLength(8);
    expect(ref.annees.some((a) => a.active)).toBe(true);

    const parent = await jeton('parent1@le-phare.ci');
    const refus = await app.inject({ method: 'GET', url: '/api/referentiel', headers: auth(parent) });
    expect(refus.statusCode).toBe(403);
  });

  it('crée une classe avec matières et frais, puis y inscrit un élève', async () => {
    const token = await jeton('secretaire@le-phare.ci');
    const ref = await chargerReferentiel(token);
    const anneeActive = ref.annees.find((a) => a.active);
    const niveau6e = ref.niveaux.find((n) => n.libelle === '6e');
    const maths = ref.matieres.find((m) => m.code === 'MAT');
    const francais = ref.matieres.find((m) => m.code === 'FRA');
    const prof = ref.enseignants[0];
    expect(anneeActive && niveau6e && maths && francais && prof).toBeTruthy();

    const nomClasse = `6e Test ${Date.now() % 100_000}`;
    let classeId: string | null = null;
    let eleveId: string | null = null;

    try {
      const payloadClasse = {
        nom: nomClasse,
        anneeScolaireId: anneeActive!.id,
        niveauId: niveau6e!.id,
        capacite: 30,
        profPrincipalId: prof!.id,
        matieres: [
          { matiereId: maths!.id, coefficient: 4, enseignantId: prof!.id },
          { matiereId: francais!.id, coefficient: 5 },
        ],
        frais: { montantInscription: 25_000, montantScolarite: 200_000 },
      };

      const creation = await app.inject({ method: 'POST', url: '/api/classes', headers: auth(token), payload: payloadClasse });
      expect(creation.statusCode).toBe(201);
      const creee = creation.json() as { id: string; nom: string };
      classeId = creee.id;
      expect(creee.nom).toBe(nomClasse);

      const doublon = await app.inject({ method: 'POST', url: '/api/classes', headers: auth(token), payload: payloadClasse });
      expect(doublon.statusCode).toBe(409);
      expect(doublon.json()).toMatchObject({ error: { code: 'CLASSE_EXISTANTE' } });

      const liste = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(token) });
      const trouvee = (liste.json() as { data: ClasseListe[] }).data.find((c) => c.id === classeId);
      expect(trouvee).toBeTruthy();
      expect(trouvee!.matieres).toHaveLength(2);
      expect(trouvee!.matieres.map((m) => m.matiere.code).sort()).toEqual(['FRA', 'MAT']);
      expect(trouvee!.effectif).toBe(0);
      expect(trouvee!.frais?.montantScolarite).toBe(200_000);

      const inscription = await app.inject({
        method: 'POST',
        url: '/api/eleves',
        headers: auth(token),
        payload: {
          nom: 'Kouadio',
          prenom: 'Marie',
          sexe: 'F',
          dateNaissance: '2013-06-15',
          lieuNaissance: 'Abidjan',
          tuteur: { nom: 'Kouadio', prenom: 'Brigitte', lien: 'Mère', telephone: '+225 07 00 00 00 00' },
          inscription: { classeId, anneeScolaireId: anneeActive!.id },
        },
      });
      expect(inscription.statusCode).toBe(201);
      const eleve = inscription.json() as { id: string; matricule: string };
      eleveId = eleve.id;
      expect(eleve.matricule).toMatch(/^MAT-25-\d{4}$/);

      const detail = await app.inject({ method: 'GET', url: `/api/eleves/${eleveId}`, headers: auth(token) });
      expect(detail.statusCode).toBe(200);
      const d = detail.json() as {
        inscriptions: Array<{ classe: { nom: string }; statut: string }>;
        tuteurs: unknown[];
        finance: { facture: number; montantDu: number; paye: number; remises: number };
      };
      expect(d.inscriptions[0]?.classe.nom).toBe(nomClasse);
      expect(d.inscriptions[0]?.statut).toBe('actif');
      expect(d.tuteurs).toHaveLength(1);
      expect(d.finance.facture).toBe(225_000);
      expect(d.finance.montantDu).toBe(225_000);
      expect(d.finance.paye).toBe(0);

      const liste2 = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(token) });
      const maj = (liste2.json() as { data: ClasseListe[] }).data.find((c) => c.id === classeId);
      expect(maj?.effectif).toBe(1);

      const adminToken = await jeton('admin@le-phare.ci');
      const journal = await app.inject({ method: 'GET', url: '/api/journal?pageSize=10', headers: auth(adminToken) });
      const actions = (journal.json() as { data: Array<{ action: string }> }).data.map((e) => e.action);
      expect(actions).toContain('classe.creer');
      expect(actions).toContain('eleve.creer');
    } finally {
      if (eleveId) {
        await prisma.inscription.deleteMany({ where: { eleveId } });
        const liens = await prisma.eleveTuteur.findMany({ where: { eleveId }, select: { tuteurId: true } });
        await prisma.eleveTuteur.deleteMany({ where: { eleveId } });
        await prisma.tuteur.deleteMany({ where: { id: { in: liens.map((l) => l.tuteurId) } } });
        await prisma.eleve.deleteMany({ where: { id: eleveId } });
      }
      if (classeId) {
        await prisma.classeMatiere.deleteMany({ where: { classeId } });
        await prisma.fraisScolaire.deleteMany({ where: { classeId } });
        await prisma.classe.deleteMany({ where: { id: classeId } });
      }
    }
  });

  it('refuse les créations sans permission et les données incohérentes', async () => {
    const enseignant = await jeton('prof.maths@le-phare.ci');
    const refus = await app.inject({
      method: 'POST',
      url: '/api/classes',
      headers: auth(enseignant),
      payload: {
        nom: 'Interdite',
        anneeScolaireId: 'x',
        niveauId: 'x',
        matieres: [{ matiereId: 'x', coefficient: 2 }],
      },
    });
    expect(refus.statusCode).toBe(403);

    const token = await jeton('admin@le-phare.ci');
    const ref = await chargerReferentiel(token);
    const anneeActive = ref.annees.find((a) => a.active)!;
    const niveau6e = ref.niveaux.find((n) => n.libelle === '6e')!;
    const matiere = ref.matieres[0]!;

    // Série d'un autre niveau → refus.
    const serieAutreNiveau = ref.series.find((s) => s.niveauId !== niveau6e.id);
    expect(serieAutreNiveau).toBeTruthy();
    const serieInvalide = await app.inject({
      method: 'POST',
      url: '/api/classes',
      headers: auth(token),
      payload: {
        nom: 'Classe série invalide',
        anneeScolaireId: anneeActive.id,
        niveauId: niveau6e.id,
        serieId: serieAutreNiveau!.id,
        matieres: [{ matiereId: matiere.id, coefficient: 2 }],
      },
    });
    expect(serieInvalide.statusCode).toBe(400);
    expect(serieInvalide.json()).toMatchObject({ error: { code: 'SERIE_INVALIDE' } });

    // Aucune matière → validation.
    const sansMatiere = await app.inject({
      method: 'POST',
      url: '/api/classes',
      headers: auth(token),
      payload: { nom: 'Classe vide', anneeScolaireId: anneeActive.id, niveauId: niveau6e.id, matieres: [] },
    });
    expect(sansMatiere.statusCode).toBe(400);
    expect(sansMatiere.json()).toMatchObject({ error: { code: 'VALIDATION' } });

    // Élève dans une classe inexistante → refus métier.
    const eleveInvalide = await app.inject({
      method: 'POST',
      url: '/api/eleves',
      headers: auth(token),
      payload: {
        nom: 'Test',
        prenom: 'Invalide',
        sexe: 'M',
        dateNaissance: '2012-01-01',
        inscription: { classeId: 'classe-inconnue', anneeScolaireId: anneeActive.id },
      },
    });
    expect(eleveInvalide.statusCode).toBe(400);
    expect(eleveInvalide.json()).toMatchObject({ error: { code: 'CLASSE_INVALIDE' } });

    // Date de naissance dans le futur → refus.
    const classes = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(token) });
    const classe6e = (classes.json() as { data: ClasseListe[] }).data.find((c) => c.nom === '6e A')!;
    const futur = await app.inject({
      method: 'POST',
      url: '/api/eleves',
      headers: auth(token),
      payload: {
        nom: 'Test',
        prenom: 'Futur',
        sexe: 'M',
        dateNaissance: '2999-01-01',
        inscription: { classeId: classe6e.id, anneeScolaireId: anneeActive.id },
      },
    });
    expect(futur.statusCode).toBe(400);
    expect(futur.json()).toMatchObject({ error: { code: 'DATE_INVALIDE' } });
  });
});

describe('Phase 2 : matières, modification, statut, import CSV et comptes', () => {
  it('gère les matières : création, modification, doublon, suppression protégée', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const code = `TST${Date.now() % 1000}`;
    let matiereId: string | null = null;
    try {
      const refus = await app.inject({
        method: 'POST',
        url: '/api/matieres',
        headers: auth(prof),
        payload: { code, nom: 'Interdite' },
      });
      expect(refus.statusCode).toBe(403);

      const creation = await app.inject({
        method: 'POST',
        url: '/api/matieres',
        headers: auth(admin),
        payload: { code: code.toLowerCase(), nom: 'Matière test', groupe: 'Tester' },
      });
      expect(creation.statusCode).toBe(201);
      const creee = creation.json() as { id: string; code: string; nom: string; utilisations: number };
      matiereId = creee.id;
      expect(creee.code).toBe(code);
      expect(creee.utilisations).toBe(0);

      const doublon = await app.inject({
        method: 'POST',
        url: '/api/matieres',
        headers: auth(admin),
        payload: { code, nom: 'Doublon' },
      });
      expect(doublon.statusCode).toBe(409);
      expect(doublon.json()).toMatchObject({ error: { code: 'MATIERE_EXISTANTE' } });

      const maj = await app.inject({
        method: 'PATCH',
        url: `/api/matieres/${matiereId}`,
        headers: auth(admin),
        payload: { nom: 'Matière test modifiée', groupe: null },
      });
      expect(maj.statusCode).toBe(200);
      expect(maj.json()).toMatchObject({ nom: 'Matière test modifiée', groupe: null });

      const liste = await app.inject({ method: 'GET', url: '/api/matieres', headers: auth(admin) });
      expect((liste.json() as { data: Array<{ code: string }> }).data.some((m) => m.code === code)).toBe(true);

      const suppression = await app.inject({
        method: 'DELETE',
        url: `/api/matieres/${matiereId}`,
        headers: auth(admin),
      });
      expect(suppression.statusCode).toBe(200);
      matiereId = null;

      const ref = await chargerReferentiel(admin);
      const utilisee = ref.matieres.find((m) => m.code === 'MAT')!;
      const protegee = await app.inject({
        method: 'DELETE',
        url: `/api/matieres/${utilisee.id}`,
        headers: auth(admin),
      });
      expect(protegee.statusCode).toBe(409);
      expect(protegee.json()).toMatchObject({ error: { code: 'MATIERE_UTILISEE' } });
    } finally {
      if (matiereId) await prisma.matiere.deleteMany({ where: { id: matiereId } });
    }
  });

  it('modifie une classe (nom, matières, frais) et protège sa suppression', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const ref = await chargerReferentiel(admin);
    const annee = ref.annees.find((a) => a.active)!;
    const niveau = ref.niveaux.find((n) => n.libelle === '6e')!;
    const maths = ref.matieres.find((m) => m.code === 'MAT')!;
    const francais = ref.matieres.find((m) => m.code === 'FRA')!;
    const anglais = ref.matieres.find((m) => m.code === 'ANG')!;
    const prof = ref.enseignants[0]!;

    let classeId: string | null = null;
    let eleveId: string | null = null;
    const nom = `5e Test ${Date.now() % 100_000}`;
    try {
      const creation = await app.inject({
        method: 'POST',
        url: '/api/classes',
        headers: auth(admin),
        payload: {
          nom,
          anneeScolaireId: annee.id,
          niveauId: niveau.id,
          capacite: 25,
          matieres: [
            { matiereId: maths.id, coefficient: 4 },
            { matiereId: francais.id, coefficient: 5 },
          ],
          frais: { montantInscription: 10_000, montantScolarite: 100_000 },
        },
      });
      expect(creation.statusCode).toBe(201);
      classeId = (creation.json() as { id: string }).id;

      const detail = await app.inject({ method: 'GET', url: `/api/classes/${classeId}`, headers: auth(admin) });
      expect(detail.statusCode).toBe(200);
      expect((detail.json() as ClasseDetail).matieres).toHaveLength(2);

      const maj = await app.inject({
        method: 'PATCH',
        url: `/api/classes/${classeId}`,
        headers: auth(admin),
        payload: {
          nom: `${nom} bis`,
          niveauId: niveau.id,
          capacite: 30,
          profPrincipalId: prof.id,
          matieres: [
            { matiereId: maths.id, coefficient: 6, enseignantId: prof.id },
            { matiereId: anglais.id, coefficient: 2 },
          ],
          frais: { montantInscription: 15_000, montantScolarite: 120_000 },
        },
      });
      expect(maj.statusCode).toBe(200);
      const corps = maj.json() as ClasseDetail;
      expect(corps.nom).toBe(`${nom} bis`);
      expect(corps.capacite).toBe(30);
      expect(corps.profPrincipal?.id).toBe(prof.id);
      expect(corps.matieres.map((m) => m.matiere.code).sort()).toEqual(['ANG', 'MAT']);
      expect(corps.matieres.find((m) => m.matiere.code === 'MAT')?.coefficient).toBe(6);
      expect(corps.frais?.montantScolarite).toBe(120_000);

      const inscription = await app.inject({
        method: 'POST',
        url: '/api/eleves',
        headers: auth(admin),
        payload: {
          nom: 'Essai',
          prenom: 'Classe',
          sexe: 'M',
          dateNaissance: '2012-04-04',
          inscription: { classeId, anneeScolaireId: annee.id },
        },
      });
      expect(inscription.statusCode).toBe(201);
      eleveId = (inscription.json() as { id: string }).id;

      const refus = await app.inject({ method: 'DELETE', url: `/api/classes/${classeId}`, headers: auth(admin) });
      expect(refus.statusCode).toBe(409);
      expect(refus.json()).toMatchObject({ error: { code: 'CLASSE_UTILISEE' } });

      const maj2 = await app.inject({
        method: 'PATCH',
        url: `/api/classes/${classeId}`,
        headers: auth(admin),
        payload: {
          nom: `${nom} bis`,
          niveauId: niveau.id,
          matieres: [{ matiereId: maths.id, coefficient: 6 }],
          frais: null,
        },
      });
      expect(maj2.statusCode).toBe(200);
      const corps2 = maj2.json() as ClasseDetail;
      expect(corps2.matieres).toHaveLength(1);
      expect(corps2.frais).toBeNull();
      expect(corps2.profPrincipal).toBeNull();

      // Une matière qui porte déjà des notes ne peut pas être retirée (classe du seed).
      const liste = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(admin) });
      const classeSeed = (liste.json() as { data: ClasseListe[] }).data.find((c) => c.nom === '6e A')!;
      const detailSeed = await app.inject({
        method: 'GET',
        url: `/api/classes/${classeSeed.id}`,
        headers: auth(admin),
      });
      const ds = detailSeed.json() as ClasseDetail;
      const retrait = await app.inject({
        method: 'PATCH',
        url: `/api/classes/${classeSeed.id}`,
        headers: auth(admin),
        payload: {
          nom: ds.nom,
          niveauId: ds.niveau.id,
          capacite: ds.capacite,
          profPrincipalId: ds.profPrincipal?.id ?? null,
          matieres: ds.matieres.slice(1).map((m) => ({
            matiereId: m.matiere.id,
            coefficient: m.coefficient,
            ...(m.enseignant ? { enseignantId: m.enseignant.id } : {}),
          })),
        },
      });
      expect(retrait.statusCode).toBe(409);
      expect(retrait.json()).toMatchObject({ error: { code: 'MATIERE_AVEC_NOTES' } });

      // Sans inscription, la suppression aboutit.
      await supprimerEleveTest(eleveId);
      eleveId = null;
      const suppression = await app.inject({ method: 'DELETE', url: `/api/classes/${classeId}`, headers: auth(admin) });
      expect(suppression.statusCode).toBe(200);
      classeId = null;
    } finally {
      if (eleveId) await supprimerEleveTest(eleveId);
      if (classeId) {
        await prisma.inscription.deleteMany({ where: { classeId } });
        await prisma.classeMatiere.deleteMany({ where: { classeId } });
        await prisma.fraisScolaire.deleteMany({ where: { classeId } });
        await prisma.classe.deleteMany({ where: { id: classeId } });
      }
    }
  });

  it('modifie la fiche élève, son tuteur et change le statut d’inscription', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const ref = await chargerReferentiel(admin);
    const annee = ref.annees.find((a) => a.active)!;
    const liste = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(admin) });
    const classe = (liste.json() as { data: ClasseListe[] }).data.find((c) => c.nom === '6e A')!;

    let eleveId: string | null = null;
    try {
      const creation = await app.inject({
        method: 'POST',
        url: '/api/eleves',
        headers: auth(admin),
        payload: {
          nom: 'Avant',
          prenom: 'Modif',
          sexe: 'M',
          dateNaissance: '2012-02-02',
          tuteur: { nom: 'Avant', prenom: 'Tuteur', lien: 'Père' },
          inscription: { classeId: classe.id, anneeScolaireId: annee.id },
        },
      });
      expect(creation.statusCode).toBe(201);
      eleveId = (creation.json() as { id: string }).id;

      const refus = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleveId}`,
        headers: auth(prof),
        payload: { nom: 'Interdit', prenom: 'Aussi', sexe: 'M', dateNaissance: '2012-02-02' },
      });
      expect(refus.statusCode).toBe(403);

      const maj = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleveId}`,
        headers: auth(admin),
        payload: {
          nom: 'Après',
          prenom: 'Modifié',
          sexe: 'M',
          dateNaissance: '2012-03-03',
          lieuNaissance: 'Bouaké',
          telephone: '0700000000',
          adresse: null,
          tuteur: {
            nom: 'Après',
            prenom: 'Tuteur',
            lien: 'Oncle',
            telephone: '0500000000',
            email: 'oncle@exemple.ci',
          },
        },
      });
      expect(maj.statusCode).toBe(200);

      const detail = await app.inject({ method: 'GET', url: `/api/eleves/${eleveId}`, headers: auth(admin) });
      const d = detail.json() as {
        eleve: {
          nom: string;
          prenom: string;
          telephone: string | null;
          lieuNaissance: string | null;
          dateNaissance: string;
        };
        tuteurs: Array<{ tuteur: { nom: string; lien: string; email: string | null } }>;
      };
      expect(d.eleve.nom).toBe('Après');
      expect(d.eleve.telephone).toBe('0700000000');
      expect(d.eleve.lieuNaissance).toBe('Bouaké');
      expect(d.eleve.dateNaissance.slice(0, 10)).toBe('2012-03-03');
      expect(d.tuteurs).toHaveLength(1);
      expect(d.tuteurs[0]?.tuteur.lien).toBe('Oncle');
      expect(d.tuteurs[0]?.tuteur.email).toBe('oncle@exemple.ci');

      const futur = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleveId}`,
        headers: auth(admin),
        payload: { nom: 'Après', prenom: 'Modifié', sexe: 'M', dateNaissance: '2999-01-01' },
      });
      expect(futur.statusCode).toBe(400);
      expect(futur.json()).toMatchObject({ error: { code: 'DATE_INVALIDE' } });

      const statut = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleveId}/statut`,
        headers: auth(admin),
        payload: { statut: 'transfere', motif: 'Déménagement', dateSortie: '2026-01-15' },
      });
      expect(statut.statusCode).toBe(200);

      const detail2 = await app.inject({ method: 'GET', url: `/api/eleves/${eleveId}`, headers: auth(admin) });
      const d2 = detail2.json() as {
        inscriptions: Array<{ statut: string; dateSortie: string | null; motif: string | null }>;
      };
      expect(d2.inscriptions[0]?.statut).toBe('transfere');
      expect(d2.inscriptions[0]?.motif).toBe('Déménagement');
      expect(d2.inscriptions[0]?.dateSortie?.slice(0, 10)).toBe('2026-01-15');

      const reactivation = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleveId}/statut`,
        headers: auth(admin),
        payload: { statut: 'actif' },
      });
      expect(reactivation.statusCode).toBe(200);
      const detail3 = await app.inject({ method: 'GET', url: `/api/eleves/${eleveId}`, headers: auth(admin) });
      const d3 = detail3.json() as {
        inscriptions: Array<{ statut: string; dateSortie: string | null; motif: string | null }>;
      };
      expect(d3.inscriptions[0]?.statut).toBe('actif');
      expect(d3.inscriptions[0]?.dateSortie).toBeNull();
      expect(d3.inscriptions[0]?.motif).toBeNull();

      const invalide = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleveId}/statut`,
        headers: auth(admin),
        payload: { statut: 'inconnu' },
      });
      expect(invalide.statusCode).toBe(400);
      const inconnu = await app.inject({
        method: 'POST',
        url: '/api/eleves/eleve-inconnu/statut',
        headers: auth(admin),
        payload: { statut: 'abandon' },
      });
      expect(inconnu.statusCode).toBe(404);
    } finally {
      if (eleveId) await supprimerEleveTest(eleveId);
    }
  });

  it('importe des élèves depuis un CSV : analyse, erreurs ligne par ligne, import et doublons', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const ref = await chargerReferentiel(admin);
    const annee = ref.annees.find((a) => a.active)!;

    const existants = await app.inject({ method: 'GET', url: '/api/eleves?pageSize=1', headers: auth(admin) });
    const existant = (existants.json() as {
      data: Array<{ nom: string; prenom: string; dateNaissance: string }>;
    }).data[0]!;

    const suffixe = Date.now() % 100_000;
    const nomNouveau = `Import${suffixe}`;
    const csv = [
      'nom;prenom;sexe;dateNaissance;lieuNaissance;tuteurNom;tuteurPrenom;tuteurLien;tuteurTelephone;classe',
      `${nomNouveau};Alpha;F;12/05/2012;Abidjan;Import;Mariette;Mère;0500000001;6e A`,
      `Erreur${suffixe};Beta;X;12/05/2012;;;;;;6e A`,
      `${existant.nom};${existant.prenom};M;${existant.dateNaissance.slice(0, 10)};;;;;;6e A`,
      `SansClasse${suffixe};Gamma;M;2011-01-01;;;;;;Classe inexistante`,
    ].join('\n');

    let eleveId: string | null = null;
    try {
      const analyse = await app.inject({
        method: 'POST',
        url: '/api/eleves/import',
        headers: auth(admin),
        payload: { csv, anneeScolaireId: annee.id, dryRun: true },
      });
      expect(analyse.statusCode).toBe(200);
      const a = analyse.json() as {
        total: number;
        valides: number;
        invalides: number;
        importes: number;
        lignes: Array<{ numero: number; valide: boolean; erreurs: string[]; classe: string }>;
      };
      expect(a.total).toBe(4);
      expect(a.valides).toBe(1);
      expect(a.invalides).toBe(3);
      expect(a.importes).toBe(0);
      expect(a.lignes[0]?.valide).toBe(true);
      expect(a.lignes[1]?.erreurs.join(' ')).toContain('Sexe invalide');
      expect(a.lignes[2]?.erreurs.join(' ')).toContain('Doublon probable');
      expect(a.lignes[3]?.erreurs.join(' ')).toContain('Classe « Classe inexistante »');

      const envoi = await app.inject({
        method: 'POST',
        url: '/api/eleves/import',
        headers: auth(admin),
        payload: { csv, anneeScolaireId: annee.id },
      });
      expect(envoi.statusCode).toBe(201);
      const e = envoi.json() as {
        importes: number;
        valides: number;
        crees: Array<{ id: string; matricule: string; nom: string; prenom: string; classe: string }>;
      };
      expect(e.importes).toBe(1);
      expect(e.crees[0]?.nom).toBe(nomNouveau);
      expect(e.crees[0]?.matricule).toMatch(/^MAT-25-\d{4}$/);
      eleveId = e.crees[0]!.id;

      const trouve = await app.inject({
        method: 'GET',
        url: `/api/eleves?search=${encodeURIComponent(nomNouveau)}`,
        headers: auth(admin),
      });
      const trouves = trouve.json() as {
        data: Array<{
          id: string;
          classe: { nom: string } | null;
          tuteur: { nom: string; lien: string } | null;
        }>;
      };
      expect(trouves.data).toHaveLength(1);
      expect(trouves.data[0]?.classe?.nom).toBe('6e A');
      expect(trouves.data[0]?.tuteur?.lien).toBe('Mère');

      const reimport = await app.inject({
        method: 'POST',
        url: '/api/eleves/import',
        headers: auth(admin),
        payload: { csv, anneeScolaireId: annee.id, dryRun: true },
      });
      const r = reimport.json() as { valides: number; lignes: Array<{ erreurs: string[] }> };
      expect(r.valides).toBe(0);
      expect(r.lignes[0]?.erreurs.join(' ')).toContain('Doublon probable');

      const csvSansClasse = `nom;prenom;sexe;dateNaissance\nSansDefaut${suffixe};Delta;F;2012-01-01`;
      const sansDefaut = await app.inject({
        method: 'POST',
        url: '/api/eleves/import',
        headers: auth(admin),
        payload: { csv: csvSansClasse, anneeScolaireId: annee.id, dryRun: true },
      });
      expect(
        (sansDefaut.json() as { lignes: Array<{ erreurs: string[] }> }).lignes[0]?.erreurs.join(' '),
      ).toContain('Aucune classe');

      const listeClasses = await app.inject({ method: 'GET', url: '/api/classes', headers: auth(admin) });
      const classe6eA = (listeClasses.json() as { data: ClasseListe[] }).data.find((c) => c.nom === '6e A')!;
      const avecDefaut = await app.inject({
        method: 'POST',
        url: '/api/eleves/import',
        headers: auth(admin),
        payload: {
          csv: csvSansClasse,
          anneeScolaireId: annee.id,
          classeId: classe6eA.id,
          dryRun: true,
        },
      });
      expect((avecDefaut.json() as { valides: number }).valides).toBe(1);

      const prof = await jeton('prof.maths@le-phare.ci');
      const refus = await app.inject({
        method: 'POST',
        url: '/api/eleves/import',
        headers: auth(prof),
        payload: { csv, anneeScolaireId: annee.id, dryRun: true },
      });
      expect(refus.statusCode).toBe(403);
    } finally {
      if (eleveId) await supprimerEleveTest(eleveId);
    }
  });

  it('gère les comptes : création avec mot de passe généré, modification, réinitialisation, garde-fous', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const email = `test.${Date.now()}@le-phare.ci`;
    let utilisateurId: string | null = null;
    try {
      const refus = await app.inject({
        method: 'POST',
        url: '/api/utilisateurs',
        headers: auth(secretaire),
        payload: { email, nom: 'Test', prenom: 'Compte', role: 'enseignant' },
      });
      expect(refus.statusCode).toBe(403);

      const superadmin = await app.inject({
        method: 'POST',
        url: '/api/utilisateurs',
        headers: auth(admin),
        payload: { email, nom: 'Test', prenom: 'Compte', role: 'superadmin' },
      });
      expect(superadmin.statusCode).toBe(400);

      const creation = await app.inject({
        method: 'POST',
        url: '/api/utilisateurs',
        headers: auth(admin),
        payload: { email, nom: 'Test', prenom: 'Compte', role: 'enseignant', specialite: 'Informatique' },
      });
      expect(creation.statusCode).toBe(201);
      const cree = creation.json() as {
        id: string;
        role: string;
        motDePasseGenere: string | null;
        actif: boolean;
      };
      utilisateurId = cree.id;
      expect(cree.motDePasseGenere).toHaveLength(12);

      const doublon = await app.inject({
        method: 'POST',
        url: '/api/utilisateurs',
        headers: auth(admin),
        payload: { email, nom: 'Test', prenom: 'Compte', role: 'enseignant' },
      });
      expect(doublon.statusCode).toBe(409);
      expect(doublon.json()).toMatchObject({ error: { code: 'EMAIL_EXISTANT' } });

      const connexion = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email, password: cree.motDePasseGenere! },
      });
      expect(connexion.statusCode).toBe(200);

      const desactivation = await app.inject({
        method: 'PATCH',
        url: `/api/utilisateurs/${utilisateurId}`,
        headers: auth(admin),
        payload: { actif: false },
      });
      expect(desactivation.statusCode).toBe(200);
      const connexion2 = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email, password: cree.motDePasseGenere! },
      });
      expect(connexion2.statusCode).toBe(401);
      expect(connexion2.json()).toMatchObject({ error: { code: 'COMPTE_DESACTIVE' } });

      const reactivation = await app.inject({
        method: 'PATCH',
        url: `/api/utilisateurs/${utilisateurId}`,
        headers: auth(admin),
        payload: { actif: true, role: 'censeur', telephone: '0700000000' },
      });
      expect(reactivation.statusCode).toBe(200);
      expect(reactivation.json()).toMatchObject({ role: 'censeur', actif: true, telephone: '0700000000' });

      const reinit = await app.inject({
        method: 'POST',
        url: `/api/utilisateurs/${utilisateurId}/reinitialiser-mot-de-passe`,
        headers: auth(admin),
        payload: {},
      });
      expect(reinit.statusCode).toBe(200);
      const nouveau = (reinit.json() as { motDePasse: string }).motDePasse;
      expect(nouveau).toHaveLength(12);
      const connexion3 = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email, password: nouveau },
      });
      expect(connexion3.statusCode).toBe(200);
      const connexion4 = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email, password: cree.motDePasseGenere! },
      });
      expect(connexion4.statusCode).toBe(401);

      const moi = await app.inject({ method: 'GET', url: '/api/auth/me', headers: auth(admin) });
      const adminId = (moi.json() as { user: { id: string } }).user.id;
      const autoDesactivation = await app.inject({
        method: 'PATCH',
        url: `/api/utilisateurs/${adminId}`,
        headers: auth(admin),
        payload: { actif: false },
      });
      expect(autoDesactivation.statusCode).toBe(400);
      expect(autoDesactivation.json()).toMatchObject({ error: { code: 'IMPOSSIBLE_SOI_MEME' } });
      const autoRole = await app.inject({
        method: 'PATCH',
        url: `/api/utilisateurs/${adminId}`,
        headers: auth(admin),
        payload: { role: 'enseignant' },
      });
      expect(autoRole.statusCode).toBe(400);
    } finally {
      if (utilisateurId) {
        await prisma.refreshToken.deleteMany({ where: { utilisateurId } });
        await prisma.utilisateur.deleteMany({ where: { id: utilisateurId } });
      }
    }
  });
});

describe('Phase 3 : périodes, notes, bulletins PDF et appréciations', () => {
  async function contexteNotes() {
    const prof = await prisma.utilisateur.findFirstOrThrow({
      where: { email: 'prof.maths@le-phare.ci' },
      select: { id: true },
    });
    const cm = await prisma.classeMatiere.findFirstOrThrow({
      where: { enseignantId: prof.id, classe: { nom: '6e A', anneeScolaire: { active: true } } },
      select: { id: true, classeId: true, coefficient: true },
    });
    const cmAutre = await prisma.classeMatiere.findFirstOrThrow({
      where: { classeId: cm.classeId, enseignantId: { not: prof.id } },
      select: { id: true },
    });
    const periodes = await prisma.periode.findMany({
      where: { anneeScolaire: { active: true } },
      orderBy: { ordre: 'asc' },
      select: { id: true, nom: true, ordre: true, verrouillee: true },
    });
    const p1 = periodes.find((p) => p.ordre === 1)!;
    const p2 = periodes.find((p) => p.ordre === 2)!;
    const p3 = periodes.find((p) => p.ordre === 3)!;
    return { prof, cm, cmAutre, p1, p2, p3 };
  }

  it('expose les périodes de l’année active avec leur état de verrouillage', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/periodes', headers: auth(admin) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: Array<{ id: string; nom: string; ordre: number; verrouillee: boolean; nbNotes: number }>;
    };
    expect(body.data.map((p) => p.ordre)).toEqual([1, 2, 3]);
    expect(body.data[0]?.verrouillee).toBe(true);
    expect(body.data[1]?.verrouillee).toBe(false);
    expect(body.data[0]?.nbNotes).toBeGreaterThan(0);
    expect(body.data[2]?.nbNotes).toBe(0);
  });

  it('gère le cycle de vie d’une période (création, modification, verrouillage, suppression protégée)', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    let periodeId: string | null = null;
    try {
      const refus = await app.inject({
        method: 'POST',
        url: '/api/periodes',
        headers: auth(prof),
        payload: { nom: 'Interdite', type: 'examen' },
      });
      expect(refus.statusCode).toBe(403);

      const creation = await app.inject({
        method: 'POST',
        url: '/api/periodes',
        headers: auth(admin),
        payload: { nom: 'Période test', type: 'examen', dateDebut: '2026-06-01', dateFin: '2026-06-10' },
      });
      expect(creation.statusCode).toBe(201);
      const creee = creation.json() as {
        id: string;
        ordre: number;
        verrouillee: boolean;
        dateDebut: string;
      };
      periodeId = creee.id;
      expect(creee.ordre).toBe(4);
      expect(creee.verrouillee).toBe(false);
      expect(creee.dateDebut).toBe('2026-06-01');

      const conflit = await app.inject({
        method: 'POST',
        url: '/api/periodes',
        headers: auth(admin),
        payload: { nom: 'Conflit', type: 'examen', ordre: 1 },
      });
      expect(conflit.statusCode).toBe(409);
      expect(conflit.json()).toMatchObject({ error: { code: 'ORDRE_EXISTANT' } });

      const maj = await app.inject({
        method: 'PATCH',
        url: `/api/periodes/${periodeId}`,
        headers: auth(admin),
        payload: { nom: 'Période test modifiée', coefficient: 2 },
      });
      expect(maj.statusCode).toBe(200);
      expect(maj.json()).toMatchObject({ nom: 'Période test modifiée', coefficient: 2 });

      const verrou = await app.inject({
        method: 'POST',
        url: `/api/periodes/${periodeId}/verrouiller`,
        headers: auth(admin),
        payload: { verrouillee: true },
      });
      expect(verrou.statusCode).toBe(200);
      expect((verrou.json() as { verrouillee: boolean }).verrouillee).toBe(true);
      const deverrou = await app.inject({
        method: 'POST',
        url: `/api/periodes/${periodeId}/verrouiller`,
        headers: auth(admin),
        payload: { verrouillee: false },
      });
      expect((deverrou.json() as { verrouillee: boolean }).verrouillee).toBe(false);

      const ctx = await contexteNotes();
      const protegee = await app.inject({
        method: 'DELETE',
        url: `/api/periodes/${ctx.p1.id}`,
        headers: auth(admin),
      });
      expect(protegee.statusCode).toBe(409);
      expect(protegee.json()).toMatchObject({ error: { code: 'PERIODE_UTILISEE' } });

      const suppression = await app.inject({
        method: 'DELETE',
        url: `/api/periodes/${periodeId}`,
        headers: auth(admin),
      });
      expect(suppression.statusCode).toBe(200);
      periodeId = null;
    } finally {
      if (periodeId) await prisma.periode.deleteMany({ where: { id: periodeId } });
    }
  });

  it('saisit les notes d’une classe-matière : droits, verrouillage, statistiques', async () => {
    const ctx = await contexteNotes();
    const prof = await jeton('prof.maths@le-phare.ci');
    const parent = await jeton('parent1@le-phare.ci');
    const censeur = await jeton('censeur@le-phare.ci');

    const grille0 = await app.inject({
      method: 'GET',
      url: `/api/notes/grille?classeMatiereId=${ctx.cm.id}&periodeId=${ctx.p2.id}&type=interro2`,
      headers: auth(prof),
    });
    expect(grille0.statusCode).toBe(200);
    const g0 = grille0.json() as {
      eleves: Array<{ id: string; matricule: string; note: number | null }>;
      peutSaisir: boolean;
      types: string[];
    };
    expect(g0.eleves).toHaveLength(8);
    expect(g0.peutSaisir).toBe(true);
    expect(g0.types).toContain('composition');
    const [e1, e2] = g0.eleves;

    const refusParent = await app.inject({
      method: 'GET',
      url: `/api/notes/grille?classeMatiereId=${ctx.cm.id}&periodeId=${ctx.p2.id}&type=interro2`,
      headers: auth(parent),
    });
    expect(refusParent.statusCode).toBe(403);

    try {
      const enreg = await app.inject({
        method: 'PUT',
        url: '/api/notes/grille',
        headers: auth(prof),
        payload: {
          classeMatiereId: ctx.cm.id,
          periodeId: ctx.p2.id,
          type: 'interro2',
          notes: [
            { eleveId: e1!.id, valeur: 14.5 },
            { eleveId: e2!.id, valeur: 9 },
          ],
        },
      });
      expect(enreg.statusCode).toBe(200);
      expect(enreg.json()).toMatchObject({ enregistrees: 2, supprimees: 0 });

      const grille1 = await app.inject({
        method: 'GET',
        url: `/api/notes/grille?classeMatiereId=${ctx.cm.id}&periodeId=${ctx.p2.id}&type=interro2`,
        headers: auth(censeur),
      });
      const g1 = grille1.json() as {
        eleves: Array<{ id: string; note: number | null }>;
        statistiques: { moyenne: number; min: number; max: number; nombreNotes: number; tauxReussite: number };
        peutSaisir: boolean;
      };
      expect(g1.peutSaisir).toBe(true);
      expect(g1.eleves.find((e) => e.id === e1!.id)?.note).toBe(14.5);
      expect(g1.statistiques).toMatchObject({ moyenne: 11.75, min: 9, max: 14.5, nombreNotes: 2, tauxReussite: 50 });

      const efface = await app.inject({
        method: 'PUT',
        url: '/api/notes/grille',
        headers: auth(prof),
        payload: {
          classeMatiereId: ctx.cm.id,
          periodeId: ctx.p2.id,
          type: 'interro2',
          notes: [{ eleveId: e2!.id, valeur: null }],
        },
      });
      expect(efface.json()).toMatchObject({ supprimees: 1 });

      const verrou = await app.inject({
        method: 'PUT',
        url: '/api/notes/grille',
        headers: auth(prof),
        payload: {
          classeMatiereId: ctx.cm.id,
          periodeId: ctx.p1.id,
          type: 'examen',
          notes: [{ eleveId: e1!.id, valeur: 12 }],
        },
      });
      expect(verrou.statusCode).toBe(409);
      expect(verrou.json()).toMatchObject({ error: { code: 'PERIODE_VERROUILLEE' } });

      const collegue = await app.inject({
        method: 'PUT',
        url: '/api/notes/grille',
        headers: auth(prof),
        payload: {
          classeMatiereId: ctx.cmAutre.id,
          periodeId: ctx.p2.id,
          type: 'examen',
          notes: [{ eleveId: e1!.id, valeur: 12 }],
        },
      });
      expect(collegue.statusCode).toBe(403);

      const hors = await app.inject({
        method: 'PUT',
        url: '/api/notes/grille',
        headers: auth(prof),
        payload: {
          classeMatiereId: ctx.cm.id,
          periodeId: ctx.p2.id,
          type: 'examen',
          notes: [{ eleveId: 'eleve-inconnu', valeur: 12 }],
        },
      });
      expect(hors.statusCode).toBe(400);
      expect(hors.json()).toMatchObject({ error: { code: 'ELEVE_HORS_CLASSE' } });

      const horsBareme = await app.inject({
        method: 'PUT',
        url: '/api/notes/grille',
        headers: auth(prof),
        payload: {
          classeMatiereId: ctx.cm.id,
          periodeId: ctx.p2.id,
          type: 'examen',
          notes: [{ eleveId: e1!.id, valeur: 21 }],
        },
      });
      expect(horsBareme.statusCode).toBe(400);
      expect(horsBareme.json()).toMatchObject({ error: { code: 'VALIDATION' } });
    } finally {
      await prisma.note.deleteMany({
        where: { classeMatiereId: ctx.cm.id, periodeId: ctx.p2.id, type: 'interro2' },
      });
    }
  });

  it('importe des notes depuis un CSV (matricule ; note)', async () => {
    const ctx = await contexteNotes();
    const prof = await jeton('prof.maths@le-phare.ci');
    const grille = await app.inject({
      method: 'GET',
      url: `/api/notes/grille?classeMatiereId=${ctx.cm.id}&periodeId=${ctx.p2.id}&type=examen`,
      headers: auth(prof),
    });
    const eleves = (grille.json() as { eleves: Array<{ id: string; matricule: string }> }).eleves;
    const [a, b] = eleves;
    const csv = ['matricule;note', `${a!.matricule};12,5`, `${b!.matricule};25`, 'INCONNU-9999;10'].join('\n');
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/notes/import',
        headers: auth(prof),
        payload: { classeMatiereId: ctx.cm.id, periodeId: ctx.p2.id, type: 'examen', csv },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as {
        total: number;
        valides: number;
        invalides: number;
        enregistrees: number;
        lignes: Array<{ valeur: number | null; erreurs: string[]; eleve: { id: string } | null }>;
      };
      expect(body.total).toBe(3);
      expect(body.valides).toBe(1);
      expect(body.invalides).toBe(2);
      expect(body.enregistrees).toBe(1);
      expect(body.lignes[0]?.valeur).toBe(12.5);
      expect(body.lignes[1]?.erreurs.join(' ')).toContain('hors barème');
      expect(body.lignes[2]?.erreurs.join(' ')).toContain('Matricule inconnu');

      const apres = await app.inject({
        method: 'GET',
        url: `/api/notes/grille?classeMatiereId=${ctx.cm.id}&periodeId=${ctx.p2.id}&type=examen`,
        headers: auth(prof),
      });
      const notes = (apres.json() as { eleves: Array<{ id: string; note: number | null }> }).eleves;
      expect(notes.find((e) => e.id === a!.id)?.note).toBe(12.5);

      const colonnes = await app.inject({
        method: 'POST',
        url: '/api/notes/import',
        headers: auth(prof),
        payload: { classeMatiereId: ctx.cm.id, periodeId: ctx.p2.id, type: 'examen', csv: 'foo\nbar' },
      });
      const cb = colonnes.json() as { colonnesManquantes: string[]; enregistrees: number };
      expect(cb.colonnesManquantes).toEqual(['matricule', 'note']);
      expect(cb.enregistrees).toBe(0);
    } finally {
      await prisma.note.deleteMany({
        where: { classeMatiereId: ctx.cm.id, periodeId: ctx.p2.id, type: 'examen' },
      });
    }
  });

  it('calcule le bulletin d’un élève et les statistiques de classe avec le moteur du domaine', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const ctx = await contexteNotes();
    const classe = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${ctx.cm.classeId}?periodeId=${ctx.p1.id}`,
      headers: auth(admin),
    });
    expect(classe.statusCode).toBe(200);
    const bulletin = classe.json() as {
      eleves: Array<{
        id: string;
        moyenneGenerale: number | null;
        totalPoints: number;
        totalCoefficients: number;
        rang: number | null;
        mention: string | null;
        matieres: Array<{ moyenne: number | null; coefficient: number }>;
      }>;
      statistiques: {
        moyenneClasse: number | null;
        min: number | null;
        max: number | null;
        tauxReussite: number | null;
        parMatiere: Array<{ classeMatiereId: string; moyenne: number | null }>;
      };
      matieres: Array<{ classeMatiereId: string }>;
    };
    expect(bulletin.eleves).toHaveLength(8);
    expect(bulletin.matieres.length).toBeGreaterThanOrEqual(8);
    const avecMoyenne = bulletin.eleves.filter((e) => e.moyenneGenerale !== null);
    expect(avecMoyenne.length).toBeGreaterThan(0);
    for (const eleve of avecMoyenne) {
      expect(eleve.totalCoefficients).toBeGreaterThan(0);
      expect(eleve.moyenneGenerale).toBe(arrondi2(eleve.totalPoints / eleve.totalCoefficients));
      expect(eleve.rang).toBeGreaterThanOrEqual(1);
      expect(eleve.mention).toBeTruthy();
    }
    const moyenneAttendue = arrondi2(
      avecMoyenne.reduce((somme, e) => somme + (e.moyenneGenerale ?? 0), 0) / avecMoyenne.length,
    );
    expect(bulletin.statistiques.moyenneClasse).toBe(moyenneAttendue);
    expect(bulletin.statistiques.parMatiere).toHaveLength(bulletin.matieres.length);
    expect(bulletin.statistiques.parMatiere.every((m) => m.moyenne !== null)).toBe(true);

    const premier = [...avecMoyenne].sort((a, b) => (b.moyenneGenerale ?? 0) - (a.moyenneGenerale ?? 0))[0]!;
    const individuel = await app.inject({
      method: 'GET',
      url: `/api/bulletins/${premier.id}?periodeId=${ctx.p1.id}`,
      headers: auth(admin),
    });
    expect(individuel.statusCode).toBe(200);
    const indiv = individuel.json() as {
      eleve: { id: string; rang: number | null; moyenneGenerale: number | null; matieres: Array<{ moyenne: number | null; appreciation: string | null }> };
      classe: { nom: string };
    };
    expect(indiv.eleve.id).toBe(premier.id);
    expect(indiv.eleve.rang).toBe(1);
    expect(indiv.classe.nom).toBe('6e A');

    const vide = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${ctx.cm.classeId}?periodeId=${ctx.p3.id}`,
      headers: auth(admin),
    });
    expect(vide.statusCode).toBe(200);
    const vb = vide.json() as {
      eleves: Array<{ moyenneGenerale: number | null; rang: number | null; mention: string | null }>;
      statistiques: { moyenneClasse: number | null };
    };
    expect(vb.eleves.every((e) => e.moyenneGenerale === null && e.rang === null && e.mention === null)).toBe(true);
    expect(vb.statistiques.moyenneClasse).toBeNull();
  });

  it('limite l’accès des parents et élèves à leurs propres bulletins', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const parent = await jeton('parent1@le-phare.ci');
    const eleve1 = await jeton('eleve1@le-phare.ci');
    const ctx = await contexteNotes();

    const mesParent = await app.inject({ method: 'GET', url: '/api/bulletins/mes', headers: auth(parent) });
    expect(mesParent.statusCode).toBe(200);
    const mp = mesParent.json() as {
      annee: { libelle: string };
      eleves: Array<{ id: string; classe: { nom: string } | null }>;
      periodes: Array<{ id: string }>;
    };
    expect(mp.annee.libelle).toBeTruthy();
    expect(mp.eleves.length).toBeGreaterThanOrEqual(1);
    expect(mp.periodes).toHaveLength(3);

    const enfant = mp.eleves[0]!;
    const enfantBulletin = await app.inject({
      method: 'GET',
      url: `/api/bulletins/${enfant.id}?periodeId=${ctx.p1.id}`,
      headers: auth(parent),
    });
    expect(enfantBulletin.statusCode).toBe(200);

    const listeClasse = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${ctx.cm.classeId}?periodeId=${ctx.p1.id}`,
      headers: auth(admin),
    });
    const elevesClasse = (listeClasse.json() as { eleves: Array<{ id: string }> }).eleves.map((e) => e.id);
    const autre = elevesClasse.find((id) => !mp.eleves.some((e) => e.id === id))!;
    const refus = await app.inject({
      method: 'GET',
      url: `/api/bulletins/${autre}?periodeId=${ctx.p1.id}`,
      headers: auth(parent),
    });
    expect(refus.statusCode).toBe(403);
    const refusPdf = await app.inject({
      method: 'GET',
      url: `/api/bulletins/${autre}/pdf?periodeId=${ctx.p1.id}`,
      headers: auth(parent),
    });
    expect(refusPdf.statusCode).toBe(403);

    const mesEleve = await app.inject({ method: 'GET', url: '/api/bulletins/mes', headers: auth(eleve1) });
    const me = mesEleve.json() as { eleves: Array<{ id: string }> };
    expect(me.eleves).toHaveLength(1);
    const propre = await app.inject({
      method: 'GET',
      url: `/api/bulletins/${me.eleves[0]!.id}?periodeId=${ctx.p1.id}`,
      headers: auth(eleve1),
    });
    expect(propre.statusCode).toBe(200);
    const camarade = elevesClasse.find((id) => id !== me.eleves[0]!.id)!;
    const interdit = await app.inject({
      method: 'GET',
      url: `/api/bulletins/${camarade}?periodeId=${ctx.p1.id}`,
      headers: auth(eleve1),
    });
    expect(interdit.statusCode).toBe(403);

    const staff = await app.inject({ method: 'GET', url: '/api/bulletins/mes', headers: auth(admin) });
    expect(staff.statusCode).toBe(403);
    const eleveClasse = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${ctx.cm.classeId}?periodeId=${ctx.p1.id}`,
      headers: auth(eleve1),
    });
    expect(eleveClasse.statusCode).toBe(403);
  });

  it('génère les bulletins PDF (individuel et classe) en application/pdf', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const ctx = await contexteNotes();
    const classe = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${ctx.cm.classeId}?periodeId=${ctx.p1.id}`,
      headers: auth(admin),
    });
    const eleves = (classe.json() as { eleves: Array<{ id: string }> }).eleves;

    const individuel = await app.inject({
      method: 'GET',
      url: `/api/bulletins/${eleves[0]!.id}/pdf?periodeId=${ctx.p1.id}`,
      headers: auth(admin),
    });
    expect(individuel.statusCode).toBe(200);
    expect(individuel.headers['content-type']).toContain('application/pdf');
    expect(String(individuel.headers['content-disposition'])).toContain('attachment;');
    const pdf = individuel.rawPayload;
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(5000);
    expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(1);

    const lot = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${ctx.cm.classeId}/pdf?periodeId=${ctx.p1.id}`,
      headers: auth(admin),
    });
    expect(lot.statusCode).toBe(200);
    expect(lot.headers['content-type']).toContain('application/pdf');
    const pdfLot = lot.rawPayload;
    expect((pdfLot.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(eleves.length);
  });

  it('enregistre, modifie et supprime les appréciations (matière et générale) avec contrôle des droits', async () => {
    const ctx = await contexteNotes();
    const prof = await jeton('prof.maths@le-phare.ci');
    const admin = await jeton('admin@le-phare.ci');
    const grille = await app.inject({
      method: 'GET',
      url: `/api/notes/grille?classeMatiereId=${ctx.cm.id}&periodeId=${ctx.p2.id}&type=devoir`,
      headers: auth(prof),
    });
    const eleve = (grille.json() as { eleves: Array<{ id: string }> }).eleves[0]!;
    try {
      const matiere = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(prof),
        payload: { periodeId: ctx.p2.id, classeMatiereId: ctx.cm.id, texte: 'Bon trimestre, continue ainsi.' },
      });
      expect(matiere.statusCode).toBe(200);

      const collegue = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(prof),
        payload: { periodeId: ctx.p2.id, classeMatiereId: ctx.cmAutre.id, texte: 'Interdit' },
      });
      expect(collegue.statusCode).toBe(403);

      const generaleRefus = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(prof),
        payload: { periodeId: ctx.p2.id, texte: 'Générale interdite' },
      });
      expect(generaleRefus.statusCode).toBe(403);
      // Un parent ne peut pas rédiger d'appréciation.
      const parent = await jeton('parent1@le-phare.ci');
      const parentRefus = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(parent),
        payload: { periodeId: ctx.p2.id, texte: 'Intrus' },
      });
      expect(parentRefus.statusCode).toBe(403);
      // Le directeur (notes.verrouiller sans notes.saisir) peut rédiger la synthèse du conseil.
      const directeur = await jeton('directeur@le-phare.ci');
      const generale = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(directeur),
        payload: { periodeId: ctx.p2.id, texte: 'Ensemble satisfaisant, poursuivez vos efforts.' },
      });
      expect(generale.statusCode).toBe(200);

      const verrou = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(admin),
        payload: { periodeId: ctx.p1.id, texte: 'Trop tard' },
      });
      expect(verrou.statusCode).toBe(409);
      expect(verrou.json()).toMatchObject({ error: { code: 'PERIODE_VERROUILLEE' } });

      const bulletin = await app.inject({
        method: 'GET',
        url: `/api/bulletins/${eleve.id}?periodeId=${ctx.p2.id}`,
        headers: auth(admin),
      });
      const b = bulletin.json() as {
        eleve: {
          appreciationGenerale: string | null;
          matieres: Array<{ classeMatiereId: string; appreciation: string | null }>;
        };
      };
      expect(b.eleve.appreciationGenerale).toBe('Ensemble satisfaisant, poursuivez vos efforts.');
      expect(b.eleve.matieres.find((m) => m.classeMatiereId === ctx.cm.id)?.appreciation).toBe(
        'Bon trimestre, continue ainsi.',
      );

      const maj = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(prof),
        payload: { periodeId: ctx.p2.id, classeMatiereId: ctx.cm.id, texte: 'Très bon trimestre.' },
      });
      expect(maj.statusCode).toBe(200);
      const suppr = await app.inject({
        method: 'PUT',
        url: `/api/bulletins/${eleve.id}/appreciations`,
        headers: auth(prof),
        payload: { periodeId: ctx.p2.id, classeMatiereId: ctx.cm.id, texte: '' },
      });
      expect(suppr.statusCode).toBe(200);
      const bulletin2 = await app.inject({
        method: 'GET',
        url: `/api/bulletins/${eleve.id}?periodeId=${ctx.p2.id}`,
        headers: auth(admin),
      });
      const b2 = bulletin2.json() as {
        eleve: { matieres: Array<{ classeMatiereId: string; appreciation: string | null }> };
      };
      expect(b2.eleve.matieres.find((m) => m.classeMatiereId === ctx.cm.id)?.appreciation).toBeNull();
    } finally {
      await prisma.appreciation.deleteMany({ where: { eleveId: eleve.id, periodeId: ctx.p2.id } });
    }
  });
});

describe('Phase 4 : présences, discipline et emploi du temps', () => {
  const DATE_APPEL = '2026-03-10'; // mardi
  const DATE_DIMANCHE = '2026-03-08';
  const dateOu = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

  async function contexteClasse(nom = '6e A') {
    const classe = await prisma.classe.findFirstOrThrow({
      where: { nom, anneeScolaire: { active: true } },
      select: {
        id: true,
        nom: true,
        anneeScolaireId: true,
        ecoleId: true,
        classeMatieres: {
          orderBy: { ordre: 'asc' },
          select: {
            matiereId: true,
            enseignantId: true,
            matiere: { select: { code: true } },
          },
        },
      },
    });
    const inscriptions = await prisma.inscription.findMany({
      where: {
        ecoleId: classe.ecoleId,
        classeId: classe.id,
        anneeScolaireId: classe.anneeScolaireId,
        statut: 'actif',
      },
      orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
      select: { eleveId: true, eleve: { select: { id: true, nom: true, prenom: true, matricule: true } } },
    });
    return { classe, eleves: inscriptions.map((i) => i.eleve) };
  }

  it('expose la grille d’appel d’une classe pour une date (journée et créneau)', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const ctx = await contexteClasse('6e A');

    const res = await app.inject({
      method: 'GET',
      url: `/api/presences/appel?classeId=${ctx.classe.id}&date=${DATE_APPEL}`,
      headers: auth(admin),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      classe: { id: string; nom: string; effectif: number };
      date: string;
      jour: number;
      jourOuvre: boolean;
      creneau: { id: string } | null;
      creneauxJour: Array<{ id: string; heureDebut: string; heureFin: string; matiere: { code: string } }>;
      eleves: Array<{ id: string; statut: string | null; presenceId: string | null }>;
      statistiques: Record<string, number>;
      peutSaisir: boolean;
    };
    expect(body.date).toBe(DATE_APPEL);
    expect(body.jour).toBe(2);
    expect(body.jourOuvre).toBe(true);
    expect(body.creneau).toBeNull();
    expect(body.eleves).toHaveLength(8);
    expect(body.eleves.every((e) => e.statut === null && e.presenceId === null)).toBe(true);
    expect(body.creneauxJour).toHaveLength(4);
    expect(body.creneauxJour[0]).toMatchObject({ heureDebut: '07:30', heureFin: '09:30' });
    expect(body.statistiques).toMatchObject({
      effectif: 8,
      appeles: 0,
      presents: 0,
      absents: 0,
      retards: 0,
      nonAppeles: 8,
    });
    expect(body.peutSaisir).toBe(true);

    const creneau = body.creneauxJour[0]!;
    const avecCreneau = await app.inject({
      method: 'GET',
      url: `/api/presences/appel?classeId=${ctx.classe.id}&date=${DATE_APPEL}&creneauId=${creneau.id}`,
      headers: auth(admin),
    });
    expect(avecCreneau.statusCode).toBe(200);
    expect((avecCreneau.json() as { creneau: { id: string; matiere: { code: string } } }).creneau).toMatchObject({
      id: creneau.id,
      matiere: { code: creneau.matiere.code },
    });

    const dimanche = await app.inject({
      method: 'GET',
      url: `/api/presences/appel?classeId=${ctx.classe.id}&date=${DATE_DIMANCHE}`,
      headers: auth(admin),
    });
    const dim = dimanche.json() as { jour: number; jourOuvre: boolean; creneauxJour: unknown[] };
    expect(dim.jour).toBe(7);
    expect(dim.jourOuvre).toBe(false);
    expect(dim.creneauxJour).toHaveLength(0);

    const directeur = await jeton('directeur@le-phare.ci');
    const vuDirecteur = await app.inject({
      method: 'GET',
      url: `/api/presences/appel?classeId=${ctx.classe.id}&date=${DATE_APPEL}`,
      headers: auth(directeur),
    });
    expect(vuDirecteur.statusCode).toBe(200);
    expect((vuDirecteur.json() as { peutSaisir: boolean }).peutSaisir).toBe(false);

    const secretaire = await jeton('secretaire@le-phare.ci');
    const refusSecretaire = await app.inject({
      method: 'GET',
      url: `/api/presences/appel?classeId=${ctx.classe.id}&date=${DATE_APPEL}`,
      headers: auth(secretaire),
    });
    expect(refusSecretaire.statusCode).toBe(403);

    const parent = await jeton('parent1@le-phare.ci');
    const refusParent = await app.inject({
      method: 'GET',
      url: `/api/presences/appel?classeId=${ctx.classe.id}&date=${DATE_APPEL}`,
      headers: auth(parent),
    });
    expect(refusParent.statusCode).toBe(403);
  });

  it('enregistre l’appel, justifie une absence et isole journée et créneau', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const parent = await jeton('parent1@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const ctx = await contexteClasse('6e A');
    const autre = await contexteClasse('5e B');
    const [e1, e2] = ctx.eleves;

    const lireGrille = async (creneauId?: string) => {
      const url =
        `/api/presences/appel?classeId=${ctx.classe.id}&date=${DATE_APPEL}` +
        (creneauId ? `&creneauId=${creneauId}` : '');
      const reponse = await app.inject({ method: 'GET', url, headers: auth(admin) });
      expect(reponse.statusCode).toBe(200);
      return reponse.json() as {
        creneauxJour: Array<{ id: string }>;
        eleves: Array<{ id: string; statut: string | null; motif: string | null; justifie: boolean; presenceId: string | null }>;
        statistiques: Record<string, number>;
      };
    };

    try {
      const refusSec = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(secretaire),
        payload: { classeId: ctx.classe.id, date: DATE_APPEL, lignes: [{ eleveId: e1!.id, statut: 'present' }] },
      });
      expect(refusSec.statusCode).toBe(403);
      const refusParent = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(parent),
        payload: { classeId: ctx.classe.id, date: DATE_APPEL, lignes: [{ eleveId: e1!.id, statut: 'present' }] },
      });
      expect(refusParent.statusCode).toBe(403);

      const lignes = ctx.eleves.map((eleve, index) =>
        index === 0
          ? { eleveId: eleve.id, statut: 'absent', motif: 'Maladie', justifie: true }
          : index === 1
            ? { eleveId: eleve.id, statut: 'retard', motif: 'Transport' }
            : { eleveId: eleve.id, statut: 'present' },
      );
      const enreg = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(prof),
        payload: { classeId: ctx.classe.id, date: DATE_APPEL, lignes },
      });
      expect(enreg.statusCode).toBe(200);
      expect(enreg.json()).toMatchObject({
        ok: true,
        enregistres: 8,
        statistiques: { presents: 6, absents: 1, retards: 1 },
      });

      const g1 = await lireGrille();
      expect(g1.statistiques).toMatchObject({
        effectif: 8,
        appeles: 8,
        presents: 6,
        absents: 1,
        retards: 1,
        nonAppeles: 0,
      });
      const ligne1 = g1.eleves.find((e) => e.id === e1!.id)!;
      expect(ligne1).toMatchObject({ statut: 'absent', motif: 'Maladie', justifie: true });
      expect(ligne1.presenceId).toBeTruthy();
      expect(g1.eleves.find((e) => e.id === e2!.id)).toMatchObject({
        statut: 'retard',
        motif: 'Transport',
        justifie: false,
      });

      // Mise à jour en place : présent → motif et justification remis à zéro
      const maj = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(prof),
        payload: {
          classeId: ctx.classe.id,
          date: DATE_APPEL,
          lignes: [{ eleveId: e1!.id, statut: 'present', motif: 'oubli', justifie: true }],
        },
      });
      expect(maj.statusCode).toBe(200);
      const g2 = await lireGrille();
      const ligne1Maj = g2.eleves.find((e) => e.id === e1!.id)!;
      expect(ligne1Maj).toMatchObject({ statut: 'present', motif: null, justifie: false });
      expect(ligne1Maj.presenceId).toBe(ligne1.presenceId);

      // Justification d'un retard, refus sur une présence
      const retardId = g2.eleves.find((e) => e.id === e2!.id)!.presenceId!;
      const just = await app.inject({
        method: 'POST',
        url: `/api/presences/${retardId}/justifier`,
        headers: auth(prof),
        payload: { justifie: true, motif: 'Bus en panne' },
      });
      expect(just.statusCode).toBe(200);
      expect(just.json()).toMatchObject({ justifie: true, motif: 'Bus en panne' });
      const refusPresent = await app.inject({
        method: 'POST',
        url: `/api/presences/${ligne1Maj.presenceId}/justifier`,
        headers: auth(prof),
        payload: { justifie: true },
      });
      expect(refusPresent.statusCode).toBe(400);
      expect(refusPresent.json()).toMatchObject({ error: { code: 'STATUT_INVALIDE' } });

      // Appel par créneau : isolé de l'appel « journée »
      const creneau = g2.creneauxJour[0]!;
      const enregCreneau = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(prof),
        payload: {
          classeId: ctx.classe.id,
          date: DATE_APPEL,
          creneauId: creneau.id,
          lignes: [
            { eleveId: e1!.id, statut: 'absent', motif: 'Cours manqué' },
            { eleveId: e2!.id, statut: 'present' },
          ],
        },
      });
      expect(enregCreneau.statusCode).toBe(200);
      const gCreneau = await lireGrille(creneau.id);
      expect(gCreneau.eleves.find((e) => e.id === e1!.id)).toMatchObject({
        statut: 'absent',
        motif: 'Cours manqué',
      });
      const gJour = await lireGrille();
      expect(gJour.eleves.find((e) => e.id === e1!.id)?.statut).toBe('present');

      // Créneau d'une autre classe → refus
      const creneauAutre = await prisma.creneau.findFirstOrThrow({
        where: { classeId: autre.classe.id },
        select: { id: true },
      });
      const horsClasse = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(prof),
        payload: {
          classeId: ctx.classe.id,
          date: DATE_APPEL,
          creneauId: creneauAutre.id,
          lignes: [{ eleveId: e1!.id, statut: 'present' }],
        },
      });
      expect(horsClasse.statusCode).toBe(400);
      expect(horsClasse.json()).toMatchObject({ error: { code: 'CRENEAU_INVALIDE' } });

      // Créneau de la classe un autre jour → refus
      const creneauLundi = await prisma.creneau.findFirstOrThrow({
        where: { classeId: ctx.classe.id, jour: 1 },
        select: { id: true },
      });
      const horsJour = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(prof),
        payload: {
          classeId: ctx.classe.id,
          date: DATE_APPEL,
          creneauId: creneauLundi.id,
          lignes: [{ eleveId: e1!.id, statut: 'present' }],
        },
      });
      expect(horsJour.statusCode).toBe(400);
      expect(horsJour.json()).toMatchObject({ error: { code: 'CRENEAU_HORS_JOUR' } });

      // Élève hors classe et doublon
      const eleveAutre = autre.eleves[0]!;
      const horsClasseEleve = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(prof),
        payload: {
          classeId: ctx.classe.id,
          date: DATE_APPEL,
          lignes: [{ eleveId: eleveAutre.id, statut: 'present' }],
        },
      });
      expect(horsClasseEleve.statusCode).toBe(400);
      expect(horsClasseEleve.json()).toMatchObject({ error: { code: 'ELEVE_HORS_CLASSE' } });
      const doublon = await app.inject({
        method: 'PUT',
        url: '/api/presences/appel',
        headers: auth(prof),
        payload: {
          classeId: ctx.classe.id,
          date: DATE_APPEL,
          lignes: [
            { eleveId: e1!.id, statut: 'present' },
            { eleveId: e1!.id, statut: 'absent' },
          ],
        },
      });
      expect(doublon.statusCode).toBe(400);
      expect(doublon.json()).toMatchObject({ error: { code: 'DOUBLON' } });
    } finally {
      await prisma.presence.deleteMany({ where: { date: dateOu(DATE_APPEL) } });
    }
  });

  it('suit les absences d’une classe et d’un élève, avec les droits parent / élève', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const parent1 = await jeton('parent1@le-phare.ci');
    const parent2 = await jeton('parent2@le-phare.ci');
    const eleve1 = await jeton('eleve1@le-phare.ci');
    const censeur = await jeton('censeur@le-phare.ci');
    const ctx5 = await contexteClasse('5e B');
    const p1 = await prisma.periode.findFirstOrThrow({
      where: { anneeScolaire: { active: true }, ordre: 1 },
      select: { id: true, nom: true, dateDebut: true, dateFin: true },
    });
    const p3 = await prisma.periode.findFirstOrThrow({
      where: { anneeScolaire: { active: true }, ordre: 3 },
      select: { id: true },
    });

    const suivi = await app.inject({
      method: 'GET',
      url: `/api/presences/suivi?classeId=${ctx5.classe.id}&periodeId=${p1.id}`,
      headers: auth(admin),
    });
    expect(suivi.statusCode).toBe(200);
    const s = suivi.json() as {
      joursOuvres: number;
      eleves: Array<{ eleveId: string; absences: number; absencesJustifiees: number; retards: number; tauxPresence: number | null }>;
      statistiques: { effectif: number; absences: number; absencesJustifiees: number; absencesNonJustifiees: number; retards: number; tauxPresence: number | null };
      periode: { nom: string } | null;
    };
    expect(s.periode?.nom).toBe('1er trimestre');
    expect(s.joursOuvres).toBe(nombreJoursOuvres('2025-10-01', '2025-12-19'));
    expect(s.eleves).toHaveLength(8);
    expect(s.statistiques).toMatchObject({ effectif: 8, absences: 3, retards: 3 });
    expect(s.eleves.reduce((total, e) => total + e.absences, 0)).toBe(s.statistiques.absences);
    expect(s.eleves.reduce((total, e) => total + e.retards, 0)).toBe(s.statistiques.retards);
    expect(s.eleves.every((e, i) => i === 0 || (s.eleves[i - 1]?.absences ?? 0) >= e.absences)).toBe(true);
    for (const e of s.eleves) {
      expect(e.absencesJustifiees + (e.absences - e.absencesJustifiees)).toBe(e.absences);
      expect(e.tauxPresence).not.toBeNull();
      expect(e.tauxPresence ?? -1).toBeGreaterThanOrEqual(0);
      expect(e.tauxPresence ?? 101).toBeLessThanOrEqual(100);
    }
    expect(s.statistiques.tauxPresence).not.toBeNull();
    expect(s.statistiques.absencesNonJustifiees).toBe(s.statistiques.absences - s.statistiques.absencesJustifiees);

    const vide = await app.inject({
      method: 'GET',
      url: `/api/presences/suivi?classeId=${ctx5.classe.id}&periodeId=${p3.id}`,
      headers: auth(admin),
    });
    expect(vide.statusCode).toBe(200);
    expect((vide.json() as { statistiques: Record<string, number> }).statistiques).toMatchObject({
      absences: 0,
      retards: 0,
      tauxPresence: 100,
    });

    const suiviParent = await app.inject({
      method: 'GET',
      url: `/api/presences/suivi?classeId=${ctx5.classe.id}`,
      headers: auth(parent1),
    });
    expect(suiviParent.statusCode).toBe(403);

    // Espace parent 2 : Aïcha Diallo (2nde C) a deux absences justifiées au 1er trimestre
    const mes2 = await app.inject({ method: 'GET', url: '/api/presences/mes', headers: auth(parent2) });
    expect(mes2.statusCode).toBe(200);
    const m2 = mes2.json() as {
      annee: { libelle: string };
      eleves: Array<{
        id: string;
        absences: number;
        absencesJustifiees: number;
        absencesNonJustifiees: number;
        retards: number;
        tauxPresence: number | null;
        dernieres: Array<{ date: string; statut: string; justifie: boolean }>;
      }>;
    };
    expect(m2.annee.libelle).toBeTruthy();
    expect(m2.eleves).toHaveLength(1);
    const aicha = m2.eleves[0]!;
    expect(aicha).toMatchObject({
      absences: 2,
      absencesJustifiees: 2,
      absencesNonJustifiees: 0,
      retards: 0,
    });
    expect(aicha.tauxPresence).not.toBeNull();
    expect(aicha.dernieres).toHaveLength(2);
    expect(aicha.dernieres[0]).toMatchObject({ statut: 'absent', justifie: true });

    const dossier = await app.inject({
      method: 'GET',
      url: `/api/presences/eleves/${aicha.id}?periodeId=${p1.id}`,
      headers: auth(parent2),
    });
    expect(dossier.statusCode).toBe(200);
    const d = dossier.json() as {
      eleve: { id: string };
      periode: { nom: string };
      resume: { absences: number; absencesJustifiees: number; retards: number; joursOuvres: number; tauxPresence: number | null };
      evenements: Array<{ id: string; date: string; statut: string; justifie: boolean }>;
    };
    expect(d.eleve.id).toBe(aicha.id);
    expect(d.periode.nom).toBe('1er trimestre');
    expect(d.resume).toMatchObject({ absences: 2, absencesJustifiees: 2, retards: 0 });
    expect(d.evenements).toHaveLength(2);
    expect(d.evenements[0]!.date >= d.evenements[1]!.date).toBe(true);

    // Cloisonnement : parent1 (Aya) et élève1 ne voient pas Aïcha ; l'admin n'utilise pas /mes
    const refusParent1 = await app.inject({
      method: 'GET',
      url: `/api/presences/eleves/${aicha.id}`,
      headers: auth(parent1),
    });
    expect(refusParent1.statusCode).toBe(403);
    const mesEleve = await app.inject({ method: 'GET', url: '/api/presences/mes', headers: auth(eleve1) });
    expect(mesEleve.statusCode).toBe(200);
    const me = mesEleve.json() as { eleves: Array<{ id: string }> };
    expect(me.eleves).toHaveLength(1);
    const propre = await app.inject({
      method: 'GET',
      url: `/api/presences/eleves/${me.eleves[0]!.id}`,
      headers: auth(eleve1),
    });
    expect(propre.statusCode).toBe(200);
    const interdit = await app.inject({
      method: 'GET',
      url: `/api/presences/eleves/${aicha.id}`,
      headers: auth(eleve1),
    });
    expect(interdit.statusCode).toBe(403);
    const adminMes = await app.inject({ method: 'GET', url: '/api/presences/mes', headers: auth(admin) });
    expect(adminMes.statusCode).toBe(403);

    // Justification : parent refusé, censeur autorisé (puis remise en état)
    const presenceId = d.evenements[0]!.id;
    const parentJustifie = await app.inject({
      method: 'POST',
      url: `/api/presences/${presenceId}/justifier`,
      headers: auth(parent2),
      payload: { justifie: false },
    });
    expect(parentJustifie.statusCode).toBe(403);
    const dej = await app.inject({
      method: 'POST',
      url: `/api/presences/${presenceId}/justifier`,
      headers: auth(censeur),
      payload: { justifie: false },
    });
    expect(dej.statusCode).toBe(200);
    const check = await app.inject({
      method: 'GET',
      url: `/api/presences/eleves/${aicha.id}?periodeId=${p1.id}`,
      headers: auth(parent2),
    });
    expect((check.json() as { resume: Record<string, number> }).resume).toMatchObject({
      absences: 2,
      absencesJustifiees: 1,
      absencesNonJustifiees: 1,
    });
    const rej = await app.inject({
      method: 'POST',
      url: `/api/presences/${presenceId}/justifier`,
      headers: auth(censeur),
      payload: { justifie: true },
    });
    expect(rej.statusCode).toBe(200);
  });

  it('gère la discipline : création, liste paginée, modification, suppression et droits', async () => {
    const censeur = await jeton('censeur@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const parent = await jeton('parent1@le-phare.ci');
    const ctx5 = await contexteClasse('5e B');
    const ctx6 = await contexteClasse('6e A');
    const eleve = ctx5.eleves[2]!;

    const liste = await app.inject({
      method: 'GET',
      url: `/api/discipline?classeId=${ctx5.classe.id}`,
      headers: auth(censeur),
    });
    expect(liste.statusCode).toBe(200);
    const l = liste.json() as {
      data: Array<{ id: string; type: string; eleve: { classe: { nom: string } | null } }>;
      pagination: { total: number; page: number; pageSize: number; totalPages: number };
    };
    expect(l.pagination.total).toBeGreaterThanOrEqual(1);
    expect(l.data.every((e) => e.eleve.classe?.nom === '5e B')).toBe(true);
    expect(l.data.some((e) => e.type === 'avertissement')).toBe(true);

    const refusParent = await app.inject({ method: 'GET', url: '/api/discipline', headers: auth(parent) });
    expect(refusParent.statusCode).toBe(403);

    let eventId: string | null = null;
    try {
      const creation = await app.inject({
        method: 'POST',
        url: '/api/discipline',
        headers: auth(censeur),
        payload: {
          eleveId: eleve.id,
          date: '2026-03-12',
          type: 'blame',
          motif: 'Bavardage répété en cours',
          sanction: 'Travail supplémentaire',
        },
      });
      expect(creation.statusCode).toBe(201);
      const evt = creation.json() as {
        id: string;
        date: string;
        type: string;
        motif: string;
        sanction: string | null;
        saisiPar: string | null;
        eleve: { id: string; classe: { nom: string } | null };
      };
      eventId = evt.id;
      expect(evt).toMatchObject({
        type: 'blame',
        motif: 'Bavardage répété en cours',
        sanction: 'Travail supplémentaire',
        date: '2026-03-12',
      });
      expect(evt.eleve.id).toBe(eleve.id);
      expect(evt.saisiPar).toContain('Ismaël');

      const parEleve = await app.inject({
        method: 'GET',
        url: `/api/discipline?eleveId=${eleve.id}`,
        headers: auth(censeur),
      });
      expect((parEleve.json() as { data: Array<{ id: string }> }).data.some((e) => e.id === eventId)).toBe(true);

      // Enseignant : création pour un élève de sa classe, mais pas de modification de l'événement d'un autre
      const parProf = await app.inject({
        method: 'POST',
        url: '/api/discipline',
        headers: auth(prof),
        payload: { eleveId: ctx6.eleves[0]!.id, date: '2026-03-12', type: 'autre', motif: 'Retard non justifié' },
      });
      expect(parProf.statusCode).toBe(201);
      const evtProfId = (parProf.json() as { id: string }).id;
      const modifAutre = await app.inject({
        method: 'PATCH',
        url: `/api/discipline/${eventId}`,
        headers: auth(prof),
        payload: { motif: 'Tentative de modification' },
      });
      expect(modifAutre.statusCode).toBe(403);
      const supprAutre = await app.inject({
        method: 'DELETE',
        url: `/api/discipline/${eventId}`,
        headers: auth(prof),
      });
      expect(supprAutre.statusCode).toBe(403);
      const modifSien = await app.inject({
        method: 'PATCH',
        url: `/api/discipline/${evtProfId}`,
        headers: auth(prof),
        payload: { sanction: 'Avertissement oral' },
      });
      expect(modifSien.statusCode).toBe(200);
      expect((modifSien.json() as { sanction: string | null }).sanction).toBe('Avertissement oral');
      const supprSien = await app.inject({
        method: 'DELETE',
        url: `/api/discipline/${evtProfId}`,
        headers: auth(prof),
      });
      expect(supprSien.statusCode).toBe(200);

      // Parent refusé à la création ; validation des entrées
      const creationParent = await app.inject({
        method: 'POST',
        url: '/api/discipline',
        headers: auth(parent),
        payload: { eleveId: eleve.id, date: '2026-03-12', type: 'autre', motif: 'Test parent' },
      });
      expect(creationParent.statusCode).toBe(403);
      const invalide = await app.inject({
        method: 'POST',
        url: '/api/discipline',
        headers: auth(censeur),
        payload: { eleveId: eleve.id, date: '2026-03-12', type: 'inconnu', motif: 'x' },
      });
      expect(invalide.statusCode).toBe(400);
      expect(invalide.json()).toMatchObject({ error: { code: 'VALIDATION' } });

      // Modification par le censeur puis suppression
      const maj = await app.inject({
        method: 'PATCH',
        url: `/api/discipline/${eventId}`,
        headers: auth(censeur),
        payload: { type: 'exclusion', dureeJours: 2, sanction: 'Exclusion temporaire de 2 jours' },
      });
      expect(maj.statusCode).toBe(200);
      expect(maj.json()).toMatchObject({ type: 'exclusion', dureeJours: 2 });
      const suppr = await app.inject({
        method: 'DELETE',
        url: `/api/discipline/${eventId}`,
        headers: auth(censeur),
      });
      expect(suppr.statusCode).toBe(200);
      const apres = await app.inject({
        method: 'GET',
        url: `/api/discipline?eleveId=${eleve.id}`,
        headers: auth(censeur),
      });
      expect((apres.json() as { data: Array<{ id: string }> }).data.some((e) => e.id === evt.id)).toBe(false);
      eventId = null;
    } finally {
      if (eventId) await prisma.evenementDiscipline.deleteMany({ where: { id: eventId } });
      await prisma.evenementDiscipline.deleteMany({
        where: { motif: 'Retard non justifié', date: dateOu('2026-03-12') },
      });
    }
  });

  it('gère l’emploi du temps : lecture, conflits classe / enseignant / salle et CRUD', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const directeur = await jeton('directeur@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const eleve1 = await jeton('eleve1@le-phare.ci');
    const parent = await jeton('parent1@le-phare.ci');
    const ctx6 = await contexteClasse('6e A');
    const ctx5 = await contexteClasse('5e B');
    const profUser = await prisma.utilisateur.findFirstOrThrow({
      where: { email: 'prof.maths@le-phare.ci' },
      select: { id: true },
    });

    const grille = await app.inject({
      method: 'GET',
      url: `/api/emploi-du-temps?classeId=${ctx6.classe.id}`,
      headers: auth(admin),
    });
    expect(grille.statusCode).toBe(200);
    const gg = grille.json() as {
      classe: { id: string; nom: string };
      data: Array<{ id: string; jour: number; heureDebut: string; heureFin: string; matiere: { id: string }; enseignant: { id: string } | null }>;
    };
    expect(gg.classe.nom).toBe('6e A');
    expect(gg.data.length).toBeGreaterThanOrEqual(10);
    expect(
      gg.data.every(
        (c, i) =>
          i === 0 ||
          (gg.data[i - 1]!.jour < c.jour ||
            (gg.data[i - 1]!.jour === c.jour && gg.data[i - 1]!.heureDebut <= c.heureDebut)),
      ),
    ).toBe(true);

    const sansParam = await app.inject({ method: 'GET', url: '/api/emploi-du-temps', headers: auth(admin) });
    expect(sansParam.statusCode).toBe(400);
    expect(sansParam.json()).toMatchObject({ error: { code: 'PARAMETRE_MANQUANT' } });

    const grilleProf = await app.inject({
      method: 'GET',
      url: `/api/emploi-du-temps?enseignantId=${profUser.id}`,
      headers: auth(admin),
    });
    expect(grilleProf.statusCode).toBe(200);
    const gp = grilleProf.json() as { enseignant: { id: string }; data: Array<{ enseignant: { id: string } | null }> };
    expect(gp.enseignant.id).toBe(profUser.id);
    expect(gp.data.length).toBeGreaterThan(0);
    expect(gp.data.every((c) => c.enseignant?.id === profUser.id)).toBe(true);

    // Élève : uniquement sa classe ; parent : pas de permission ; enseignant : lecture seule
    const eleveGrille = await app.inject({ method: 'GET', url: '/api/emploi-du-temps', headers: auth(eleve1) });
    expect(eleveGrille.statusCode).toBe(200);
    expect((eleveGrille.json() as { classe: { id: string } }).classe.id).toBe(ctx6.classe.id);
    const eleveAutre = await app.inject({
      method: 'GET',
      url: `/api/emploi-du-temps?classeId=${ctx5.classe.id}`,
      headers: auth(eleve1),
    });
    expect(eleveAutre.statusCode).toBe(403);
    const grilleParent = await app.inject({
      method: 'GET',
      url: `/api/emploi-du-temps?classeId=${ctx6.classe.id}`,
      headers: auth(parent),
    });
    expect(grilleParent.statusCode).toBe(403);

    const mat6 = ctx6.classe.classeMatieres[0]!.matiereId;
    const refusProf = await app.inject({
      method: 'POST',
      url: '/api/emploi-du-temps',
      headers: auth(prof),
      payload: { classeId: ctx6.classe.id, matiereId: mat6, jour: 6, heureDebut: '08:00', heureFin: '10:00' },
    });
    expect(refusProf.statusCode).toBe(403);

    let creeId: string | null = null;
    let matiereOrphelineId: string | null = null;
    try {
      // Conflit de classe : mardi 07:30-09:00 (un cours occupe déjà 07:30-09:30 en 6e A)
      const conflit = await app.inject({
        method: 'POST',
        url: '/api/emploi-du-temps',
        headers: auth(directeur),
        payload: { classeId: ctx6.classe.id, matiereId: mat6, jour: 2, heureDebut: '07:30', heureFin: '09:00' },
      });
      expect(conflit.statusCode).toBe(409);
      expect(conflit.json()).toMatchObject({ error: { code: 'CONFLIT_HORAIRE' } });
      const detailsConflit = (conflit.json() as { error: { details: Array<{ type: string }> } }).error.details;
      expect(detailsConflit.some((d) => d.type === 'classe')).toBe(true);

      // Créneau libre : samedi 08:00-10:00 en 6e A
      const creation = await app.inject({
        method: 'POST',
        url: '/api/emploi-du-temps',
        headers: auth(directeur),
        payload: {
          classeId: ctx6.classe.id,
          matiereId: mat6,
          jour: 6,
          heureDebut: '08:00',
          heureFin: '10:00',
          salle: 'Salle 201',
        },
      });
      expect(creation.statusCode).toBe(201);
      const cree = creation.json() as {
        id: string;
        jour: number;
        heureDebut: string;
        heureFin: string;
        salle: string | null;
        classe: { id: string };
        enseignant: { id: string } | null;
      };
      creeId = cree.id;
      expect(cree).toMatchObject({ jour: 6, heureDebut: '08:00', heureFin: '10:00', salle: 'Salle 201' });
      expect(cree.classe.id).toBe(ctx6.classe.id);
      const cm6 = ctx6.classe.classeMatieres.find((cm) => cm.matiereId === mat6);
      expect(cree.enseignant?.id ?? null).toBe(cm6?.enseignantId ?? null);

      // Conflit de salle : autre classe, même créneau, même salle (casse différente)
      const mat5 = ctx5.classe.classeMatieres.find((cm) => cm.enseignantId !== (cm6?.enseignantId ?? null))?.matiereId ?? ctx5.classe.classeMatieres[0]!.matiereId;
      const conflitSalle = await app.inject({
        method: 'POST',
        url: '/api/emploi-du-temps',
        headers: auth(admin),
        payload: {
          classeId: ctx5.classe.id,
          matiereId: mat5,
          jour: 6,
          heureDebut: '09:00',
          heureFin: '11:00',
          salle: 'salle 201',
        },
      });
      expect(conflitSalle.statusCode).toBe(409);
      expect(
        (conflitSalle.json() as { error: { details: Array<{ type: string }> } }).error.details.some(
          (d) => d.type === 'salle',
        ),
      ).toBe(true);

      // Conflit d'enseignant : prof.maths a déjà cours le lundi 07:30-09:30 en 6e A
      const conflitProf = await app.inject({
        method: 'POST',
        url: '/api/emploi-du-temps',
        headers: auth(admin),
        payload: {
          classeId: ctx5.classe.id,
          matiereId: mat5,
          enseignantId: profUser.id,
          jour: 1,
          heureDebut: '08:00',
          heureFin: '09:00',
          salle: 'Salle 305',
        },
      });
      expect(conflitProf.statusCode).toBe(409);
      expect(
        (conflitProf.json() as { error: { details: Array<{ type: string }> } }).error.details.some(
          (d) => d.type === 'enseignant',
        ),
      ).toBe(true);

      // Matière non enseignée dans la classe
      const ecole = await prisma.ecole.findFirstOrThrow({ select: { id: true } });
      const orpheline = await prisma.matiere.create({
        data: { ecoleId: ecole.id, code: 'TSTP4', nom: 'Atelier hors classe' },
        select: { id: true },
      });
      matiereOrphelineId = orpheline.id;
      const horsClasse = await app.inject({
        method: 'POST',
        url: '/api/emploi-du-temps',
        headers: auth(admin),
        payload: { classeId: ctx6.classe.id, matiereId: orpheline.id, jour: 6, heureDebut: '14:00', heureFin: '15:00' },
      });
      expect(horsClasse.statusCode).toBe(400);
      expect(horsClasse.json()).toMatchObject({ error: { code: 'MATIERE_HORS_CLASSE' } });

      // Validation des horaires
      const invalide = await app.inject({
        method: 'POST',
        url: '/api/emploi-du-temps',
        headers: auth(admin),
        payload: { classeId: ctx6.classe.id, matiereId: mat6, jour: 6, heureDebut: '10:00', heureFin: '09:00' },
      });
      expect(invalide.statusCode).toBe(400);
      expect(invalide.json()).toMatchObject({ error: { code: 'VALIDATION' } });

      // Modification : déplacement le samedi 10:00-12:00, salle 202 (sans conflit, soi-même ignoré)
      const maj = await app.inject({
        method: 'PATCH',
        url: `/api/emploi-du-temps/${creeId}`,
        headers: auth(directeur),
        payload: {
          classeId: ctx6.classe.id,
          matiereId: mat6,
          jour: 6,
          heureDebut: '10:00',
          heureFin: '12:00',
          salle: 'Salle 202',
        },
      });
      expect(maj.statusCode).toBe(200);
      expect(maj.json()).toMatchObject({ heureDebut: '10:00', heureFin: '12:00', salle: 'Salle 202' });
      const meme = await app.inject({
        method: 'PATCH',
        url: `/api/emploi-du-temps/${creeId}`,
        headers: auth(directeur),
        payload: {
          classeId: ctx6.classe.id,
          matiereId: mat6,
          jour: 6,
          heureDebut: '10:00',
          heureFin: '12:00',
          salle: 'Salle 202',
        },
      });
      expect(meme.statusCode).toBe(200);

      // Suppression
      const suppr = await app.inject({
        method: 'DELETE',
        url: `/api/emploi-du-temps/${creeId}`,
        headers: auth(directeur),
      });
      expect(suppr.statusCode).toBe(200);
      const apres = await app.inject({
        method: 'GET',
        url: `/api/emploi-du-temps?classeId=${ctx6.classe.id}`,
        headers: auth(admin),
      });
      expect((apres.json() as { data: Array<{ id: string }> }).data.some((c) => c.id === cree.id)).toBe(false);
      creeId = null;
    } finally {
      if (creeId) await prisma.creneau.deleteMany({ where: { id: creeId } });
      if (matiereOrphelineId) await prisma.matiere.deleteMany({ where: { id: matiereOrphelineId } });
    }
  });
});

describe('Phase 5 : finance', () => {
  const DATE_PAIEMENT = '2026-03-12';
  const marqueur = (): string => `test-p5-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  async function contexteFinance() {
    const annee = await prisma.anneeScolaire.findFirstOrThrow({
      where: { active: true },
      select: { id: true, ecoleId: true, libelle: true },
    });
    const classe = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaireId: annee.id },
      select: {
        id: true,
        nom: true,
        fraisScolaires: {
          select: {
            id: true,
            montantInscription: true,
            montantScolarite: true,
            echeances: {
              orderBy: { ordre: 'asc' },
              select: { id: true, ordre: true, libelle: true, montant: true, dateLimite: true },
            },
          },
        },
      },
    });
    const inscriptions = await prisma.inscription.findMany({
      where: { ecoleId: annee.ecoleId, classeId: classe.id, anneeScolaireId: annee.id, statut: 'actif' },
      orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
      select: { eleveId: true, eleve: { select: { id: true, nom: true, prenom: true, matricule: true } } },
    });
    return { annee, classe, eleves: inscriptions.map((i) => i.eleve) };
  }

  async function nettoyer(options: { cleIdempotence?: string; remiseId?: string | null }) {
    if (options.cleIdempotence) {
      await prisma.paiement.deleteMany({ where: { cleIdempotence: options.cleIdempotence } });
    }
    if (options.remiseId) {
      await prisma.remise.deleteMany({ where: { id: options.remiseId } });
    }
  }

  it('expose la situation financière par élève : cohérence, filtres et accès', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const parent = await jeton('parent1@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const ctx = await contexteFinance();

    interface LigneSituation {
      eleveId: string;
      matricule: string;
      nom: string;
      prenom: string;
      classe: { id: string; nom: string } | null;
      facture: number;
      remise: number;
      montantDu: number;
      paye: number;
      solde: number;
      statut: 'solde' | 'partiel' | 'impaye' | 'trop_percu';
    }
    interface SituationBody {
      annee: { libelle: string };
      devise: string;
      statistiques: {
        effectif: number;
        factureTotale: number;
        remisesTotales: number;
        montantDuTotal: number;
        encaisse: number;
        reste: number;
        tauxRecouvrement: number;
        impayes: number;
        partiels: number;
        soldes: number;
        tropPercus: number;
      };
      data: LigneSituation[];
      pagination: { page: number; pageSize: number; total: number; totalPages: number };
    }

    const res = await app.inject({ method: 'GET', url: '/api/finance/situation?pageSize=100', headers: auth(secretaire) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as SituationBody;
    expect(body.annee.libelle).toBe('2025-2026');
    expect(body.devise).toBe('XOF');
    expect(body.pagination.total).toBeGreaterThanOrEqual(32);
    expect(body.data).toHaveLength(body.pagination.total);
    for (const ligne of body.data) {
      expect(ligne.montantDu).toBe(ligne.facture - ligne.remise);
      expect(ligne.montantDu).toBeGreaterThanOrEqual(0);
      expect(ligne.solde).toBe(ligne.montantDu - ligne.paye);
      expect(['solde', 'partiel', 'impaye', 'trop_percu']).toContain(ligne.statut);
      expect(ligne.classe?.nom).toBeTruthy();
    }
    const stats = body.statistiques;
    expect(stats.effectif).toBe(body.pagination.total);
    expect(stats.montantDuTotal).toBe(stats.factureTotale - stats.remisesTotales);
    expect(stats.encaisse).toBeGreaterThan(0);
    expect(stats.reste).toBeGreaterThan(0);
    expect(stats.tauxRecouvrement).toBeGreaterThan(0);
    expect(stats.tauxRecouvrement).toBeLessThanOrEqual(100);
    expect(stats.impayes + stats.partiels + stats.soldes + stats.tropPercus).toBe(stats.effectif);

    // Filtre par classe
    const parClasse = await app.inject({
      method: 'GET',
      url: `/api/finance/situation?classeId=${ctx.classe.id}&pageSize=100`,
      headers: auth(admin),
    });
    expect(parClasse.statusCode).toBe(200);
    const bodyClasse = parClasse.json() as SituationBody;
    expect(bodyClasse.pagination.total).toBe(ctx.eleves.length);
    expect(bodyClasse.data.every((l) => l.classe?.id === ctx.classe.id)).toBe(true);
    expect(bodyClasse.statistiques.effectif).toBe(ctx.eleves.length);

    // Filtre par statut
    const impayes = await app.inject({ method: 'GET', url: '/api/finance/situation?statut=impaye&pageSize=100', headers: auth(admin) });
    const bodyImpayes = impayes.json() as SituationBody;
    expect(bodyImpayes.data.every((l) => l.statut === 'impaye')).toBe(true);
    expect(bodyImpayes.data.length).toBeGreaterThan(0);

    // Recherche par matricule (accents / casse ignorés)
    const eleve = ctx.eleves[0]!;
    const recherche = await app.inject({
      method: 'GET',
      url: `/api/finance/situation?recherche=${encodeURIComponent(eleve.matricule.toLowerCase())}`,
      headers: auth(admin),
    });
    const bodyRecherche = recherche.json() as SituationBody;
    expect(bodyRecherche.data).toHaveLength(1);
    expect(bodyRecherche.data[0]).toMatchObject({ eleveId: eleve.id, matricule: eleve.matricule });

    // Accès refusés
    expect((await app.inject({ method: 'GET', url: '/api/finance/situation' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/finance/situation', headers: auth(parent) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/finance/situation', headers: auth(prof) })).statusCode).toBe(403);
  });

  it('renvoie le dossier financier d’un élève (remise, échéances, paiements)', async () => {
    const comptable = await jeton('comptable@le-phare.ci');
    const remise = await prisma.remise.findFirstOrThrow({
      where: { type: 'pourcentage', actif: true, anneeScolaire: { active: true } },
      select: { eleveId: true, valeur: true },
    });
    const res = await app.inject({ method: 'GET', url: `/api/finance/eleves/${remise.eleveId}`, headers: auth(comptable) });
    expect(res.statusCode).toBe(200);
    const dos = res.json() as {
      devise: string;
      eleve: { id: string; nom: string; prenom: string; matricule: string; statutInscription: string; classe: { id: string; nom: string } };
      frais: { montantInscription: number; montantScolarite: number; facture: number; remiseTotale: number; montantDu: number };
      remises: Array<{ type: string; valeur: number; actif: boolean; motif: string }>;
      echeances: Array<{ id: string; libelle: string; montant: number; dateLimite: string; ordre: number; paye: number; statut: string }>;
      paiements: Array<{ id: string; montant: number; recuNumero: string; statut: string; echeance: { libelle: string } | null }>;
      resume: { facture: number; remiseTotale: number; montantDu: number; paye: number; solde: number; statut: string };
    };
    expect(dos.eleve.classe.nom).toBe('6e A');
    expect(dos.frais.facture).toBe(270_000);
    expect(dos.frais.remiseTotale).toBe(Math.round((270_000 * Number(remise.valeur)) / 100));
    expect(dos.frais.montantDu).toBe(dos.frais.facture - dos.frais.remiseTotale);
    expect(dos.remises.some((r) => r.type === 'pourcentage' && r.actif)).toBe(true);
    expect(dos.resume.montantDu).toBe(dos.frais.montantDu);
    expect(dos.resume.solde).toBe(dos.resume.montantDu - dos.resume.paye);
    expect(dos.echeances.map((e) => e.ordre)).toEqual([1, 2, 3]);
    const totalEcheances = dos.echeances.reduce((somme, e) => somme + e.montant, 0);
    expect(totalEcheances).toBe(240_000);
    for (const echeance of dos.echeances) {
      expect(['payee', 'partielle', 'en_retard', 'a_venir']).toContain(echeance.statut);
      expect(echeance.dateLimite).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(dos.paiements.length).toBeGreaterThan(0);
    expect(dos.paiements[0]?.recuNumero).toMatch(/^REC-\d{4}-\d{5}$/);

    const inconnu = await app.inject({ method: 'GET', url: '/api/finance/eleves/eleve-inconnu', headers: auth(comptable) });
    expect(inconnu.statusCode).toBe(404);
  });

  it('encaisse un paiement, le rejoue sans doublon, génère le reçu et l’annule', async () => {
    const comptable = await jeton('comptable@le-phare.ci');
    const ctx = await contexteFinance();
    const eleve = ctx.eleves[0]!;
    const cle = marqueur();

    const lireDossier = async () => {
      const res = await app.inject({ method: 'GET', url: `/api/finance/eleves/${eleve.id}`, headers: auth(comptable) });
      expect(res.statusCode).toBe(200);
      return res.json() as {
        resume: { paye: number; solde: number; statut: string };
        echeances: Array<{ id: string; paye: number }>;
        paiements: Array<{ id: string; montant: number; statut: string; motifAnnulation: string | null }>;
      };
    };

    try {
      const avant = await lireDossier();
      const echeance = avant.echeances[0]!;
      const payload = {
        eleveId: eleve.id,
        montant: 5_000,
        type: 'scolarite',
        datePaiement: DATE_PAIEMENT,
        mode: 'Especes',
        echeanceId: echeance.id,
        cleIdempotence: cle,
      };

      const creation = await app.inject({ method: 'POST', url: '/api/finance/paiements', headers: auth(comptable), payload });
      expect(creation.statusCode).toBe(201);
      const paiement = creation.json() as {
        id: string; recuNumero: string; montant: number; type: string; datePaiement: string; mode: string;
        statut: string; eleve: { id: string }; classe: { nom: string } | null; caissier: { nom: string; prenom: string };
        echeance: { id: string; libelle: string } | null;
      };
      expect(paiement.recuNumero).toMatch(/^REC-2026-\d{5}$/);
      expect(paiement).toMatchObject({
        montant: 5_000, type: 'scolarite', datePaiement: DATE_PAIEMENT, mode: 'Especes', statut: 'valide',
        eleve: { id: eleve.id }, classe: { nom: '6e A' },
      });
      expect(paiement.echeance?.id).toBe(echeance.id);
      expect(paiement.caissier.nom).toBeTruthy();

      // Rejeu avec la même clé d'idempotence : même paiement, aucun doublon
      const rejeu = await app.inject({ method: 'POST', url: '/api/finance/paiements', headers: auth(comptable), payload });
      expect(rejeu.statusCode).toBe(200);
      const rejeuBody = rejeu.json() as { id: string; recuNumero: string; dejaEnregistre: boolean };
      expect(rejeuBody).toMatchObject({ id: paiement.id, recuNumero: paiement.recuNumero, dejaEnregistre: true });
      expect(await prisma.paiement.count({ where: { cleIdempotence: cle } })).toBe(1);

      // La situation reflète le paiement (dossier et échéance liée)
      const apres = await lireDossier();
      expect(apres.resume.paye).toBe(avant.resume.paye + 5_000);
      expect(apres.resume.solde).toBe(avant.resume.solde - 5_000);
      expect(apres.paiements.some((p) => p.id === paiement.id && p.statut === 'valide')).toBe(true);
      expect(apres.echeances.find((e) => e.id === echeance.id)?.paye).toBe(echeance.paye + 5_000);

      // Reçu PDF
      const recu = await app.inject({ method: 'GET', url: `/api/finance/paiements/${paiement.id}/recu`, headers: auth(comptable) });
      expect(recu.statusCode).toBe(200);
      expect(recu.headers['content-type']).toContain('application/pdf');
      expect(String(recu.headers['content-disposition'])).toContain('.pdf');
      expect(recu.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
      expect(recu.rawPayload.length).toBeGreaterThan(5_000);

      // Annulation (écriture inverse, le paiement reste consultable)
      const annulation = await app.inject({
        method: 'POST',
        url: `/api/finance/paiements/${paiement.id}/annuler`,
        headers: auth(comptable),
        payload: { motif: 'Erreur de saisie' },
      });
      expect(annulation.statusCode).toBe(200);
      expect(annulation.json()).toMatchObject({ id: paiement.id, statut: 'annule', motifAnnulation: 'Erreur de saisie' });
      const encore = await app.inject({
        method: 'POST',
        url: `/api/finance/paiements/${paiement.id}/annuler`,
        headers: auth(comptable),
        payload: { motif: 'Déjà annulé' },
      });
      expect(encore.statusCode).toBe(409);
      const motifCourt = await app.inject({
        method: 'POST',
        url: `/api/finance/paiements/${paiement.id}/annuler`,
        headers: auth(comptable),
        payload: { motif: 'x' },
      });
      expect(motifCourt.statusCode).toBe(400);

      const final = await lireDossier();
      expect(final.resume.paye).toBe(avant.resume.paye);
      expect(final.resume.solde).toBe(avant.resume.solde);
      const paiementAnnule = final.paiements.find((p) => p.id === paiement.id);
      expect(paiementAnnule).toMatchObject({ statut: 'annule', motifAnnulation: 'Erreur de saisie' });
    } finally {
      await nettoyer({ cleIdempotence: cle });
    }
  });

  it('valide les paiements et réserve l’encaissement aux rôles autorisés', async () => {
    const comptable = await jeton('comptable@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const parent = await jeton('parent1@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const directeur = await jeton('directeur@le-phare.ci');
    const ctx = await contexteFinance();
    const eleve = ctx.eleves[0]!;
    const base = { eleveId: eleve.id, montant: 1_000, type: 'autre', datePaiement: DATE_PAIEMENT, mode: 'Especes' };

    const poster = (payload: Record<string, unknown>, token: string) =>
      app.inject({ method: 'POST', url: '/api/finance/paiements', headers: auth(token), payload });

    expect((await poster({ ...base, montant: 0 }, comptable)).statusCode).toBe(400);
    expect((await poster({ ...base, montant: -500 }, comptable)).statusCode).toBe(400);
    expect((await poster({ ...base, type: 'inconnu' }, comptable)).statusCode).toBe(400);
    expect((await poster({ ...base, mode: 'Bitcoin' }, comptable)).statusCode).toBe(400);
    expect((await poster({ ...base, datePaiement: '12/03/2026' }, comptable)).statusCode).toBe(400);
    expect((await poster({ ...base, eleveId: 'eleve-inconnu' }, comptable)).statusCode).toBe(404);

    const autreEcheance = await prisma.echeance.findFirstOrThrow({
      where: { fraisScolaire: { classe: { nom: '5e B', anneeScolaire: { active: true } } } },
      select: { id: true },
    });
    const horsClasse = await poster({ ...base, echeanceId: autreEcheance.id }, comptable);
    expect(horsClasse.statusCode).toBe(400);
    expect(horsClasse.json()).toMatchObject({ error: { code: 'ECHEANCE_INVALIDE' } });

    // Seul le comptable (et l'admin) porte finance.encaisser
    for (const [role, token] of [
      ['secretaire', secretaire],
      ['parent', parent],
      ['enseignant', prof],
      ['directeur', directeur],
    ] as const) {
      const res = await poster(base, token);
      expect(res.statusCode, role).toBe(403);
    }
    expect((await app.inject({ method: 'POST', url: '/api/finance/paiements', payload: base })).statusCode).toBe(401);
  });

  it('journalise les encaissements : filtres, statistiques et statut annulé', async () => {
    const comptable = await jeton('comptable@le-phare.ci');
    const ctx = await contexteFinance();
    const eleve = ctx.eleves[1]!;
    const cle = marqueur();

    interface JournalBody {
      data: Array<{ id: string; montant: number; statut: string; mode: string; datePaiement: string; recuNumero: string; caissier: { nom: string } | null; echeance: { id: string } | null }>;
      pagination: { total: number };
      statistiques: { total: number; encaisse: number; nbEncaisse: number; nbAnnules: number };
    }

    try {
      const creation = await app.inject({
        method: 'POST',
        url: '/api/finance/paiements',
        headers: auth(comptable),
        payload: { eleveId: eleve.id, montant: 7_500, type: 'autre', datePaiement: '2026-02-03', mode: 'Cheque', reference: `CHQ-${cle}`, cleIdempotence: cle },
      });
      expect(creation.statusCode).toBe(201);
      const paiement = creation.json() as { id: string; recuNumero: string };

      const parRecu = await app.inject({ method: 'GET', url: `/api/finance/paiements?recherche=${paiement.recuNumero}`, headers: auth(comptable) });
      expect(parRecu.statusCode).toBe(200);
      const body = parRecu.json() as JournalBody;
      expect(body.pagination.total).toBe(1);
      expect(body.data[0]).toMatchObject({ id: paiement.id, montant: 7_500, statut: 'valide', mode: 'Cheque', datePaiement: '2026-02-03' });
      expect(body.data[0]?.caissier).toBeTruthy();
      expect(body.statistiques).toMatchObject({ total: 1, encaisse: 7_500, nbEncaisse: 1, nbAnnules: 0 });

      // Filtres date + mode
      const filtre = await app.inject({
        method: 'GET',
        url: `/api/finance/paiements?dateDu=2026-02-03&dateAu=2026-02-03&mode=Cheque&recherche=${paiement.recuNumero}`,
        headers: auth(comptable),
      });
      expect((filtre.json() as JournalBody).data).toHaveLength(1);
      const horsDate = await app.inject({
        method: 'GET',
        url: `/api/finance/paiements?dateDu=2026-02-04&recherche=${paiement.recuNumero}`,
        headers: auth(comptable),
      });
      expect((horsDate.json() as JournalBody).data).toHaveLength(0);

      // Annulation puis relecture : le paiement passe en statut annulé, l'encaissement retombe à zéro
      await app.inject({
        method: 'POST',
        url: `/api/finance/paiements/${paiement.id}/annuler`,
        headers: auth(comptable),
        payload: { motif: 'Chèque rejeté' },
      });
      const annules = await app.inject({
        method: 'GET',
        url: `/api/finance/paiements?statut=annule&recherche=${paiement.recuNumero}`,
        headers: auth(comptable),
      });
      const bodyAnnules = annules.json() as JournalBody;
      expect(bodyAnnules.data).toHaveLength(1);
      expect(bodyAnnules.data[0]?.statut).toBe('annule');
      expect(bodyAnnules.statistiques).toMatchObject({ total: 1, encaisse: 0, nbEncaisse: 0, nbAnnules: 1 });

      // Le reçu d'un paiement annulé reste téléchargeable
      const recu = await app.inject({ method: 'GET', url: `/api/finance/paiements/${paiement.id}/recu`, headers: auth(comptable) });
      expect(recu.statusCode).toBe(200);
      expect(recu.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    } finally {
      await nettoyer({ cleIdempotence: cle });
    }
  });

  it('gère les remises : création, déduction, désactivation douce et droits', async () => {
    const comptable = await jeton('comptable@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const ctx = await contexteFinance();
    const remisesExistantes = await prisma.remise.findMany({
      where: { anneeScolaire: { active: true } },
      select: { eleveId: true },
    });
    const eleve = ctx.eleves.find((e) => !remisesExistantes.some((r) => r.eleveId === e.id))!;

    const lire = async () => {
      const res = await app.inject({ method: 'GET', url: `/api/finance/eleves/${eleve.id}`, headers: auth(comptable) });
      expect(res.statusCode).toBe(200);
      return res.json() as { frais: { facture: number; remiseTotale: number; montantDu: number } };
    };

    let remiseId: string | null = null;
    try {
      const avant = await lire();
      const creation = await app.inject({
        method: 'POST',
        url: '/api/finance/remises',
        headers: auth(comptable),
        payload: { eleveId: eleve.id, type: 'montant', valeur: 15_000, motif: 'Test P5 remise' },
      });
      expect(creation.statusCode).toBe(201);
      const remise = creation.json() as {
        id: string; type: string; valeur: number; motif: string; actif: boolean;
        classe: { nom: string } | null; autorisePar: { nom: string; prenom: string } | null;
      };
      remiseId = remise.id;
      expect(remise).toMatchObject({ type: 'montant', valeur: 15_000, motif: 'Test P5 remise', actif: true });
      expect(remise.classe?.nom).toBe('6e A');
      expect(remise.autorisePar).toBeTruthy();

      const apres = await lire();
      expect(apres.frais.remiseTotale).toBe(avant.frais.remiseTotale + 15_000);
      expect(apres.frais.montantDu).toBe(avant.frais.montantDu - 15_000);

      // Désactivation douce : la remise reste dans la liste mais n'est plus déduite
      const desactivation = await app.inject({
        method: 'PATCH',
        url: `/api/finance/remises/${remise.id}`,
        headers: auth(comptable),
        payload: { actif: false },
      });
      expect(desactivation.statusCode).toBe(200);
      expect(desactivation.json()).toMatchObject({ id: remise.id, actif: false });
      expect((await lire()).frais.montantDu).toBe(avant.frais.montantDu);

      const liste = await app.inject({ method: 'GET', url: `/api/finance/remises?actif=false`, headers: auth(comptable) });
      expect(liste.statusCode).toBe(200);
      const bodyListe = liste.json() as { annee: { libelle: string }; data: Array<{ id: string; actif: boolean }> };
      expect(bodyListe.annee.libelle).toBe('2025-2026');
      expect(bodyListe.data.find((r) => r.id === remise.id)?.actif).toBe(false);
      expect(bodyListe.data.every((r) => r.actif === false)).toBe(true);

      // Validations et permissions
      const pourcentageTropEleve = await app.inject({
        method: 'POST', url: '/api/finance/remises', headers: auth(comptable),
        payload: { eleveId: eleve.id, type: 'pourcentage', valeur: 150, motif: 'Trop élevé' },
      });
      expect(pourcentageTropEleve.statusCode).toBe(400);
      const motifCourt = await app.inject({
        method: 'POST', url: '/api/finance/remises', headers: auth(comptable),
        payload: { eleveId: eleve.id, type: 'montant', valeur: 1_000, motif: 'ab' },
      });
      expect(motifCourt.statusCode).toBe(400);
      const sansDroit = await app.inject({
        method: 'POST', url: '/api/finance/remises', headers: auth(secretaire),
        payload: { eleveId: eleve.id, type: 'montant', valeur: 1_000, motif: 'Test P5 sans droit' },
      });
      expect(sansDroit.statusCode).toBe(403);
      const vide = await app.inject({
        method: 'PATCH', url: `/api/finance/remises/${remise.id}`, headers: auth(comptable), payload: {},
      });
      expect(vide.statusCode).toBe(400);
    } finally {
      await nettoyer({ remiseId });
    }
  });

  it('gère les frais et échéanciers d’une classe, avec garde-fou sur les échéances payées', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const comptable = await jeton('comptable@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const ctx = await contexteFinance();
    const frais = ctx.classe.fraisScolaires[0]!;
    const original = {
      montantInscription: Number(frais.montantInscription),
      montantScolarite: Number(frais.montantScolarite),
      echeances: frais.echeances.map((e) => ({
        libelle: e.libelle,
        montant: Number(e.montant),
        dateLimite: e.dateLimite.toISOString().slice(0, 10),
      })),
    };

    interface FraisBody {
      annee: { libelle: string };
      classes: Array<{
        id: string; nom: string; effectif: number;
        frais: { montantInscription: number; montantScolarite: number; facture: number } | null;
        echeances: Array<{ id: string; libelle: string; montant: number; dateLimite: string; paye: number; statut: string }>;
      }>;
    }

    const liste = await app.inject({ method: 'GET', url: '/api/finance/frais', headers: auth(secretaire) });
    expect(liste.statusCode).toBe(200);
    const bodyListe = liste.json() as FraisBody;
    const classe6a = bodyListe.classes.find((c) => c.id === ctx.classe.id)!;
    expect(classe6a.nom).toBe('6e A');
    expect(classe6a.effectif).toBe(ctx.eleves.length);
    expect(classe6a.frais?.facture).toBe(original.montantInscription + original.montantScolarite);
    expect(classe6a.echeances).toHaveLength(3);
    expect(classe6a.echeances.map((e) => e.statut)).toEqual(['payee', 'payee', 'payee']);
    expect(classe6a.echeances[0]?.paye).toBeGreaterThan(0);

    const put = (payload: Record<string, unknown>, token: string) =>
      app.inject({ method: 'PUT', url: `/api/finance/frais/${ctx.classe.id}`, headers: auth(token), payload });

    // Somme des échéances ≠ scolarité
    const sommeIncoherente = await put(
      { ...original, echeances: [{ libelle: 'Tranche unique', montant: 1_000, dateLimite: '2026-01-15' }] },
      comptable,
    );
    expect(sommeIncoherente.statusCode).toBe(400);
    expect(sommeIncoherente.json()).toMatchObject({ error: { code: 'VALIDATION' } });

    // Supprimer une échéance qui porte des paiements : refusé avant toute écriture
    const suppressionRefusee = await put(
      {
        ...original,
        echeances: [
          { libelle: '1re tranche', montant: 160_000, dateLimite: '2025-10-15' },
          { libelle: '2e tranche', montant: 80_000, dateLimite: '2026-01-15' },
        ],
      },
      comptable,
    );
    expect(suppressionRefusee.statusCode).toBe(409);
    expect(suppressionRefusee.json()).toMatchObject({ error: { code: 'ECHEANCE_UTILISEE' } });

    // Sans finance.gerer
    expect((await put(original, secretaire)).statusCode).toBe(403);

    // Modification valide puis restauration
    const modifie = {
      montantInscription: original.montantInscription + 5_000,
      montantScolarite: original.montantScolarite,
      echeances: original.echeances.map((e, index) =>
        index === 0 ? { ...e, libelle: '1re tranche (septembre)', dateLimite: '2025-10-20' } : e,
      ),
    };
    try {
      const maj = await put(modifie, admin);
      expect(maj.statusCode).toBe(200);
      const bodyMaj = maj.json() as {
        classeId: string;
        frais: { montantInscription: number; montantScolarite: number; facture: number };
        echeances: Array<{ id: string; libelle: string; dateLimite: string; paye: number }>;
      };
      expect(bodyMaj.classeId).toBe(ctx.classe.id);
      expect(bodyMaj.frais).toMatchObject({
        montantInscription: original.montantInscription + 5_000,
        montantScolarite: original.montantScolarite,
      });
      expect(bodyMaj.frais.facture).toBe(original.montantInscription + 5_000 + original.montantScolarite);
      expect(bodyMaj.echeances[0]).toMatchObject({ libelle: '1re tranche (septembre)', dateLimite: '2025-10-20' });
      expect(bodyMaj.echeances[0]?.id).toBe(frais.echeances[0]?.id);
      expect(bodyMaj.echeances[0]?.paye).toBeGreaterThan(0);
    } finally {
      const restauration = await put(original, comptable);
      expect(restauration.statusCode).toBe(200);
    }

    const restaure = await app.inject({ method: 'GET', url: '/api/finance/frais', headers: auth(admin) });
    const c6a = (restaure.json() as FraisBody).classes.find((c) => c.id === ctx.classe.id)!;
    expect(c6a.frais?.facture).toBe(original.montantInscription + original.montantScolarite);
    expect(c6a.echeances[0]?.libelle).toBe(original.echeances[0]?.libelle);
    expect(c6a.echeances[0]?.dateLimite).toBe(original.echeances[0]?.dateLimite);
  });

  it('sert la situation financière des enfants aux parents uniquement', async () => {
    const parent1 = await jeton('parent1@le-phare.ci');
    const parent2 = await jeton('parent2@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const eleve1 = await jeton('eleve1@le-phare.ci');

    interface MesBody {
      annee: { libelle: string };
      devise: string;
      eleves: Array<{
        eleveId: string; nom: string; prenom: string; classe: { id: string; nom: string } | null;
        resume: { facture: number; remiseTotale: number; montantDu: number; paye: number; solde: number; statut: string };
        echeances: Array<{ statut: string; montant: number; paye: number }>;
        derniersPaiements: Array<{ recuNumero: string; montant: number; statut: string }>;
      }>;
    }

    const res = await app.inject({ method: 'GET', url: '/api/finance/mes', headers: auth(parent1) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as MesBody;
    expect(body.annee.libelle).toBe('2025-2026');
    expect(body.devise).toBe('XOF');
    expect(body.eleves.length).toBeGreaterThanOrEqual(1);
    for (const enfant of body.eleves) {
      expect(enfant.resume.solde).toBe(enfant.resume.montantDu - enfant.resume.paye);
      expect(enfant.resume.montantDu).toBe(enfant.resume.facture - enfant.resume.remiseTotale);
      expect(['solde', 'partiel', 'impaye', 'trop_percu']).toContain(enfant.resume.statut);
      expect(enfant.echeances.length).toBeGreaterThan(0);
      for (const echeance of enfant.echeances) {
        expect(['payee', 'partielle', 'en_retard', 'a_venir']).toContain(echeance.statut);
      }
    }
    const aya = body.eleves.find((e) => e.nom === 'Kouadio');
    expect(aya).toMatchObject({ prenom: 'Aya', classe: { nom: '6e A' } });
    expect(aya?.derniersPaiements.length).toBeGreaterThan(0);
    expect(aya?.derniersPaiements[0]?.recuNumero).toMatch(/^REC-\d{4}-\d{5}$/);

    const second = await app.inject({ method: 'GET', url: '/api/finance/mes', headers: auth(parent2) });
    expect(second.statusCode).toBe(200);
    const body2 = second.json() as MesBody;
    const aicha = body2.eleves.find((e) => e.nom === 'Diallo');
    expect(aicha).toMatchObject({ prenom: 'Aïcha', classe: { nom: '2nde C' } });
    expect(aicha?.resume.paye).toBeGreaterThan(0);

    expect((await app.inject({ method: 'GET', url: '/api/finance/mes', headers: auth(secretaire) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/finance/mes', headers: auth(eleve1) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/finance/mes' })).statusCode).toBe(401);

    // Un parent télécharge les reçus de ses propres enfants uniquement.
    const paiementAya = await prisma.paiement.findFirstOrThrow({
      where: { statut: 'valide', eleve: { nom: 'Kouadio', prenom: 'Aya' } },
      select: { id: true },
    });
    const recuParent = await app.inject({ method: 'GET', url: `/api/finance/paiements/${paiementAya.id}/recu`, headers: auth(parent1) });
    expect(recuParent.statusCode).toBe(200);
    expect(recuParent.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    const recuAutreParent = await app.inject({ method: 'GET', url: `/api/finance/paiements/${paiementAya.id}/recu`, headers: auth(parent2) });
    expect(recuAutreParent.statusCode).toBe(403);
  });
});

describe('Phase 6 : pilotage, clôture et réinscriptions', () => {
  interface StatsMoyennesBody {
    effectif: number;
    evalues: number;
    moyenne: number | null;
    min: number | null;
    max: number | null;
    tauxReussite: number | null;
    mentions: Record<string, number>;
  }
  interface StatistiquesBody {
    annee: { id: string; libelle: string; dateDebut: string; dateFin: string; active: boolean; clotureeLe: string | null };
    annees: Array<{ id: string; libelle: string; active: boolean; clotureeLe: string | null }>;
    effectifs: {
      total: number;
      filles: number;
      garcons: number;
      parClasse: Array<{ classeId: string; nom: string; effectif: number; filles: number; garcons: number }>;
    };
    reussite: {
      parPeriode: Array<StatsMoyennesBody & { periodeId: string; nom: string; ordre: number }>;
      parClasse: Array<StatsMoyennesBody & { classeId: string; nom: string }>;
      globale: StatsMoyennesBody;
    };
    finances: {
      factureTotale: number;
      remisesTotales: number;
      montantDuTotal: number;
      encaisse: number;
      reste: number;
      tauxRecouvrement: number;
      parClasse: Array<{
        classeId: string;
        nom: string;
        effectif: number;
        facture: number;
        remise: number;
        montantDu: number;
        encaisse: number;
        reste: number;
        tauxRecouvrement: number;
      }>;
      parMode: Array<{ mode: string; montant: number; nb: number }>;
    };
    assiduite: {
      joursOuvres: number;
      absences: number;
      absencesJustifiees: number;
      absencesNonJustifiees: number;
      retards: number;
      tauxPresence: number | null;
      parClasse: Array<{ classeId: string; nom: string; absences: number; retards: number; tauxPresence: number | null }>;
    };
    discipline: { total: number; parType: Record<string, number> };
    impayes: {
      disponible: boolean;
      total: number;
      montant: number;
      liste: Array<{
        eleveId: string;
        nom: string;
        prenom: string;
        classe: { id: string; nom: string } | null;
        tuteur: { nom: string; prenom: string; telephone: string | null; lien: string } | null;
        montantEchu: number;
        soldeTotal: number;
        joursRetardMax: number;
        echeances: Array<{ libelle: string; dateLimite: string; reste: number; joursRetard: number }>;
      }>;
    };
  }
  interface ApercuEleve {
    inscriptionId: string;
    eleveId: string;
    matricule: string;
    nom: string;
    prenom: string;
    classe: { id: string; nom: string };
    moyenneAnnuelle: number | null;
    decisionProposee: 'admis' | 'passage_conditionnel' | 'redouble' | 'exclusion' | null;
    reinscrire: boolean;
    classeCibleId: string | null;
  }
  interface Apercu {
    annee: { id: string; libelle: string; dateDebut: string; dateFin: string; active: boolean; clotureeLe: string | null };
    anneeSuivante: { libelle: string; dateDebut: string; dateFin: string };
    classesSuivantes: Array<{ sourceId: string; nom: string; niveau: string; ordre: number; serie: string | null }>;
    periodes: Array<{
      nom: string;
      type: string;
      ordre: number;
      dateDebut: string | null;
      dateFin: string | null;
      dateLimiteSaisie: string | null;
      coefficient: number;
    }>;
    eleves: ApercuEleve[];
  }

  it('expose des statistiques complètes et cohérentes avec la finance', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const res = await app.inject({ method: 'GET', url: '/api/pilotage/statistiques', headers: auth(directeur) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as StatistiquesBody;

    const active = body.annees.find((a) => a.active);
    expect(active).toBeTruthy();
    expect(body.annee.id).toBe(active!.id);
    expect(body.annee.clotureeLe).toBeNull();

    // Effectifs
    expect(body.effectifs.total).toBeGreaterThanOrEqual(32);
    expect(body.effectifs.filles + body.effectifs.garcons).toBe(body.effectifs.total);
    expect(body.effectifs.parClasse.reduce((s, c) => s + c.effectif, 0)).toBe(body.effectifs.total);
    const sixieme = body.effectifs.parClasse.find((c) => c.nom === '6e A');
    expect(sixieme?.effectif).toBe(8);

    // Réussite
    expect(body.reussite.parPeriode).toHaveLength(3);
    expect(body.reussite.parPeriode[0]).toMatchObject({ nom: '1er trimestre', ordre: 1 });

    const trimestre1 = body.reussite.parPeriode[0]!;
    expect(trimestre1.evalues).toBeGreaterThan(0);
    expect(trimestre1.moyenne).toBeGreaterThanOrEqual(0);
    expect(trimestre1.moyenne).toBeLessThanOrEqual(20);
    expect(trimestre1.tauxReussite).toBeGreaterThanOrEqual(0);
    expect(trimestre1.tauxReussite).toBeLessThanOrEqual(100);
    expect(trimestre1.min).toBeLessThanOrEqual(trimestre1.max!);
    expect(Object.values(trimestre1.mentions).reduce((s, n) => s + n, 0)).toBe(trimestre1.evalues);

    // Troisième trimestre sans notes : évalués à 0, taux nul
    expect(body.reussite.parPeriode[2]).toMatchObject({ evalues: 0, moyenne: null, tauxReussite: null });

    expect(body.reussite.parClasse).toHaveLength(body.effectifs.parClasse.length);
    const reussite6e = body.reussite.parClasse.find((c) => c.nom === '6e A');
    expect(reussite6e?.effectif).toBe(8);
    expect(reussite6e?.evalues).toBeGreaterThan(0);
    expect(body.reussite.globale.evalues).toBeGreaterThan(0);
    expect(body.reussite.globale.moyenne).toBeGreaterThanOrEqual(0);
    expect(body.reussite.globale.moyenne).toBeLessThanOrEqual(20);

    // Finances : cohérentes avec la situation des paiements
    expect(body.finances.factureTotale).toBeGreaterThan(0);
    expect(arrondi2(body.finances.factureTotale - body.finances.remisesTotales)).toBe(body.finances.montantDuTotal);
    expect(body.finances.reste).toBeGreaterThanOrEqual(0);
    expect(body.finances.tauxRecouvrement).toBeGreaterThanOrEqual(0);
    expect(body.finances.tauxRecouvrement).toBeLessThanOrEqual(100);
    expect(body.finances.parClasse.reduce((s, c) => s + c.facture, 0)).toBe(body.finances.factureTotale);
    expect(body.finances.parClasse.reduce((s, c) => s + c.encaisse, 0)).toBe(body.finances.encaisse);
    expect(body.finances.parMode.reduce((s, m) => s + m.montant, 0)).toBe(body.finances.encaisse);
    expect(body.finances.parMode.every((m) => m.nb > 0 && m.montant > 0)).toBe(true);

    const situation = await app.inject({ method: 'GET', url: '/api/finance/situation', headers: auth(directeur) });
    expect(situation.statusCode).toBe(200);
    const situationBody = situation.json() as {
      statistiques: { effectif: number; factureTotale: number; remisesTotales: number; montantDuTotal: number; encaisse: number; reste: number; tauxRecouvrement: number };
    };
    expect(body.finances.factureTotale).toBe(situationBody.statistiques.factureTotale);
    expect(body.finances.remisesTotales).toBe(situationBody.statistiques.remisesTotales);
    expect(body.finances.montantDuTotal).toBe(situationBody.statistiques.montantDuTotal);
    expect(body.finances.encaisse).toBe(situationBody.statistiques.encaisse);
    expect(body.finances.reste).toBe(situationBody.statistiques.reste);
    expect(body.finances.tauxRecouvrement).toBe(situationBody.statistiques.tauxRecouvrement);
    expect(body.effectifs.total).toBe(situationBody.statistiques.effectif);

    // Assiduité
    expect(body.assiduite.joursOuvres).toBeGreaterThan(0);
    expect(body.assiduite.absences).toBe(body.assiduite.absencesJustifiees + body.assiduite.absencesNonJustifiees);
    expect(body.assiduite.tauxPresence).toBeGreaterThanOrEqual(0);
    expect(body.assiduite.tauxPresence).toBeLessThanOrEqual(100);
    expect(body.assiduite.parClasse).toHaveLength(body.effectifs.parClasse.length);

    // Discipline
    expect(body.discipline.total).toBe(Object.values(body.discipline.parType).reduce((s, n) => s + n, 0));

    // Impayés à relancer
    expect(body.impayes.disponible).toBe(true);
    expect(body.impayes.liste).toHaveLength(body.impayes.total);
    expect(body.impayes.total).toBeGreaterThan(0);
    expect(arrondi2(body.impayes.montant)).toBe(arrondi2(body.impayes.liste.reduce((s, e) => s + e.montantEchu, 0)));
    for (const ligne of body.impayes.liste) {
      expect(ligne.montantEchu).toBeGreaterThan(0);
      expect(ligne.echeances.length).toBeGreaterThan(0);
      expect(ligne.soldeTotal).toBeGreaterThanOrEqual(0);
      expect(ligne.joursRetardMax).toBeGreaterThan(0);
      for (const echeance of ligne.echeances) {
        expect(echeance.dateLimite < new Date().toISOString().slice(0, 10)).toBe(true);
        expect(echeance.reste).toBeGreaterThan(0);
      }
    }
    for (let i = 1; i < body.impayes.liste.length; i += 1) {
      expect(body.impayes.liste[i - 1]!.montantEchu).toBeGreaterThanOrEqual(body.impayes.liste[i]!.montantEchu);
    }
  });

  it('restreint les statistiques aux rôles habilités et refuse une année inconnue', async () => {
    for (const email of ['admin@le-phare.ci', 'censeur@le-phare.ci', 'comptable@le-phare.ci']) {
      const token = await jeton(email);
      const res = await app.inject({ method: 'GET', url: '/api/pilotage/statistiques', headers: auth(token) });
      expect(res.statusCode, email).toBe(200);
    }
    for (const email of ['secretaire@le-phare.ci', 'prof.maths@le-phare.ci', 'surveillant@le-phare.ci', 'parent1@le-phare.ci', 'eleve1@le-phare.ci']) {
      const token = await jeton(email);
      const res = await app.inject({ method: 'GET', url: '/api/pilotage/statistiques', headers: auth(token) });
      expect(res.statusCode, email).toBe(403);
    }
    expect((await app.inject({ method: 'GET', url: '/api/pilotage/statistiques' })).statusCode).toBe(401);

    const directeur = await jeton('directeur@le-phare.ci');
    const inconnue = await app.inject({ method: 'GET', url: '/api/pilotage/statistiques?anneeId=inconnue', headers: auth(directeur) });
    expect(inconnue.statusCode).toBe(404);
    const sansAuth = await app.inject({ method: 'GET', url: '/api/pilotage/archives?anneeId=x' });
    expect(sansAuth.statusCode).toBe(401);
  });

  it('sert les archives d’une année : classes, périodes et droit d’impression', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const comptable = await jeton('comptable@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const annee = await prisma.anneeScolaire.findFirstOrThrow({ where: { active: true }, select: { id: true } });

    const res = await app.inject({ method: 'GET', url: `/api/pilotage/archives?anneeId=${annee.id}`, headers: auth(directeur) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      annee: { id: string; libelle: string; active: boolean; clotureeLe: string | null };
      peutImprimerBulletins: boolean;
      classes: Array<{ id: string; nom: string; niveau: string; effectif: number }>;
      periodes: Array<{ id: string; nom: string; ordre: number; verrouillee: boolean }>;
    };
    expect(body.annee.id).toBe(annee.id);
    expect(body.annee.libelle).toBe('2025-2026');
    expect(body.peutImprimerBulletins).toBe(true);
    expect(body.classes.find((c) => c.nom === '6e A')).toMatchObject({ niveau: '6e', effectif: 8 });
    expect(body.periodes.map((p) => p.ordre)).toEqual([1, 2, 3]);
    expect(body.periodes[0]).toMatchObject({ nom: '1er trimestre', verrouillee: true });

    const resComptable = await app.inject({ method: 'GET', url: `/api/pilotage/archives?anneeId=${annee.id}`, headers: auth(comptable) });
    expect(resComptable.statusCode).toBe(200);
    expect((resComptable.json() as { peutImprimerBulletins: boolean }).peutImprimerBulletins).toBe(false);

    expect((await app.inject({ method: 'GET', url: `/api/pilotage/archives?anneeId=${annee.id}`, headers: auth(secretaire) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/pilotage/archives', headers: auth(directeur) })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/pilotage/archives?anneeId=inconnue', headers: auth(directeur) })).statusCode).toBe(404);
  });

  it('réinscrit un élève dans une année non clôturée et change sa classe', async () => {
    const secretaire = await jeton('secretaire@le-phare.ci');
    const prof = await jeton('prof.maths@le-phare.ci');
    const annee = await prisma.anneeScolaire.findFirstOrThrow({
      where: { active: true },
      select: { id: true, ecoleId: true },
    });
    const classe6eA = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaireId: annee.id },
      select: { id: true, niveauId: true },
    });
    const classe5eB = await prisma.classe.findFirstOrThrow({
      where: { nom: '5e B', anneeScolaireId: annee.id },
      select: { id: true },
    });
    const eleve = await prisma.eleve.findFirstOrThrow({
      where: { nom: 'Kouadio', prenom: 'Aya', ecoleId: annee.ecoleId },
      select: {
        id: true,
        inscriptions: {
          where: { anneeScolaireId: annee.id },
          select: { id: true, classeId: true },
        },
      },
    });
    const inscription = eleve.inscriptions[0]!;
    expect(inscription.classeId).toBe(classe6eA.id);

    let anneeTempId: string | null = null;
    let classeTempId: string | null = null;
    const libelleTemp = `P6-${Date.now()}`;
    try {
      // Options d'inscription
      const options = await app.inject({ method: 'GET', url: `/api/eleves/${eleve.id}/inscription-options`, headers: auth(secretaire) });
      expect(options.statusCode).toBe(200);
      const optionsBody = options.json() as {
        annees: Array<{ id: string; libelle: string; active: boolean; dejaInscrit: boolean; classes: Array<{ id: string; nom: string }> }>;
      };
      const active = optionsBody.annees.find((a) => a.id === annee.id)!;
      expect(active.active).toBe(true);
      expect(active.dejaInscrit).toBe(true);
      expect(active.classes.map((c) => c.nom)).toContain('5e B');

      // Changement de classe : 6e A → 5e B puis retour
      const vers5e = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleve.id}/inscriptions/${inscription.id}`,
        headers: auth(secretaire),
        payload: { classeId: classe5eB.id },
      });
      expect(vers5e.statusCode).toBe(200);
      expect(vers5e.json()).toMatchObject({ ok: true, inscriptionId: inscription.id, classe: { id: classe5eB.id, nom: '5e B' } });
      const fiche = await app.inject({ method: 'GET', url: `/api/eleves/${eleve.id}`, headers: auth(secretaire) });
      const ficheBody = fiche.json() as { inscriptions: Array<{ id: string; classe: { id: string; nom: string } }> };
      expect(ficheBody.inscriptions.find((i) => i.id === inscription.id)?.classe).toMatchObject({ id: classe5eB.id, nom: '5e B' });

      const retour = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleve.id}/inscriptions/${inscription.id}`,
        headers: auth(secretaire),
        payload: { classeId: classe6eA.id },
      });
      expect(retour.statusCode).toBe(200);
      expect(retour.json()).toMatchObject({ ok: true, classe: { id: classe6eA.id, nom: '6e A' } });

      // Même classe : succès sans changement
      const meme = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleve.id}/inscriptions/${inscription.id}`,
        headers: auth(secretaire),
        payload: { classeId: classe6eA.id },
      });
      expect(meme.statusCode).toBe(200);

      // Validations et permissions
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/eleves/${eleve.id}/inscriptions/${inscription.id}`,
            headers: auth(secretaire),
            payload: { classeId: classe6eA.id },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/eleves/${eleve.id}/inscriptions/inconnue`,
            headers: auth(secretaire),
            payload: { classeId: classe5eB.id },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/eleves/${eleve.id}/inscriptions/${inscription.id}`,
            headers: auth(prof),
            payload: { classeId: classe5eB.id },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/eleves/${eleve.id}/inscriptions/${inscription.id}`,
            headers: auth(secretaire),
            payload: { classeId: '' },
          })
        ).statusCode,
      ).toBe(400);

      // Année future créée pour le test (non active, non clôturée)
      const anneeTemp = await prisma.anneeScolaire.create({
        data: {
          ecoleId: annee.ecoleId,
          libelle: libelleTemp,
          dateDebut: new Date('2099-09-15T00:00:00.000Z'),
          dateFin: new Date('2100-06-30T00:00:00.000Z'),
          active: false,
        },
        select: { id: true },
      });
      anneeTempId = anneeTemp.id;
      const classeTemp = await prisma.classe.create({
        data: { ecoleId: annee.ecoleId, anneeScolaireId: anneeTemp.id, niveauId: classe6eA.niveauId, nom: '6e Test' },
        select: { id: true },
      });
      classeTempId = classeTemp.id;

      // Une classe d'une autre année est refusée (changement de classe et réinscription)
      const mauvaiseClasse = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleve.id}/inscriptions/${inscription.id}`,
        headers: auth(secretaire),
        payload: { classeId: classeTemp.id },
      });
      expect(mauvaiseClasse.statusCode).toBe(400);
      expect(mauvaiseClasse.json()).toMatchObject({ error: { code: 'CLASSE_INVALIDE' } });

      const inscriptionDejaLa = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleve.id}/inscriptions`,
        headers: auth(secretaire),
        payload: { anneeScolaireId: annee.id, classeId: classe6eA.id },
      });
      expect(inscriptionDejaLa.statusCode).toBe(409);
      expect(inscriptionDejaLa.json()).toMatchObject({ error: { code: 'ELEVE_DEJA_INSCRIT' } });

      const anneeInconnue = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleve.id}/inscriptions`,
        headers: auth(secretaire),
        payload: { anneeScolaireId: 'inconnue', classeId: classe6eA.id },
      });
      expect(anneeInconnue.statusCode).toBe(400);

      const classeHorsAnnee = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleve.id}/inscriptions`,
        headers: auth(secretaire),
        payload: { anneeScolaireId: anneeTemp.id, classeId: classe6eA.id },
      });
      expect(classeHorsAnnee.statusCode).toBe(400);
      expect(classeHorsAnnee.json()).toMatchObject({ error: { code: 'CLASSE_INVALIDE' } });

      // Réinscription dans l'année future
      const reinscription = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleve.id}/inscriptions`,
        headers: auth(secretaire),
        payload: { anneeScolaireId: anneeTemp.id, classeId: classeTemp.id, dateEntree: '2099-09-15' },
      });
      expect(reinscription.statusCode).toBe(201);
      const reinscriptionBody = reinscription.json() as { inscriptionId: string; statut: string; classe: string; annee: string };
      expect(reinscriptionBody).toMatchObject({ statut: 'actif', classe: '6e Test', annee: libelleTemp });

      const enBase = await prisma.inscription.findUniqueOrThrow({
        where: { id: reinscriptionBody.inscriptionId },
        select: { eleveId: true, anneeScolaireId: true, classeId: true, dateEntree: true },
      });
      expect(enBase).toMatchObject({ eleveId: eleve.id, anneeScolaireId: anneeTemp.id, classeId: classeTemp.id });
      expect(enBase.dateEntree.toISOString().slice(0, 10)).toBe('2099-09-15');

      // Doublon dans la nouvelle année
      const doublon = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleve.id}/inscriptions`,
        headers: auth(secretaire),
        payload: { anneeScolaireId: anneeTemp.id, classeId: classeTemp.id },
      });
      expect(doublon.statusCode).toBe(409);
      expect(doublon.json()).toMatchObject({ error: { code: 'ELEVE_DEJA_INSCRIT' } });

      // Année clôturée : ni réinscription ni changement de classe
      await prisma.anneeScolaire.update({ where: { id: anneeTemp.id }, data: { clotureeLe: new Date() } });
      const cloturePatch = await app.inject({
        method: 'PATCH',
        url: `/api/eleves/${eleve.id}/inscriptions/${reinscriptionBody.inscriptionId}`,
        headers: auth(secretaire),
        payload: { classeId: classeTemp.id },
      });
      expect(cloturePatch.statusCode).toBe(409);
      expect(cloturePatch.json()).toMatchObject({ error: { code: 'ANNEE_CLOTUREE' } });
      const cloturePost = await app.inject({
        method: 'POST',
        url: `/api/eleves/${eleve.id}/inscriptions`,
        headers: auth(secretaire),
        payload: { anneeScolaireId: anneeTemp.id, classeId: classeTemp.id },
      });
      expect(cloturePost.statusCode).toBe(409);
      expect(cloturePost.json()).toMatchObject({ error: { code: 'ANNEE_CLOTUREE' } });
    } finally {
      if (anneeTempId) await prisma.inscription.deleteMany({ where: { anneeScolaireId: anneeTempId } });
      if (classeTempId) await prisma.classe.deleteMany({ where: { id: classeTempId } });
      if (anneeTempId) await prisma.anneeScolaire.deleteMany({ where: { id: anneeTempId } });
      await prisma.inscription.update({ where: { id: inscription.id }, data: { classeId: classe6eA.id } });
    }
  });

  it('prépare puis clôture l’année : archive, cloning, réinscriptions et bulletins réimprimables', async () => {
    const admin = await jeton('admin@le-phare.ci');
    const directeur = await jeton('directeur@le-phare.ci');
    const secretaire = await jeton('secretaire@le-phare.ci');
    const censeur = await jeton('censeur@le-phare.ci');
    const comptable = await jeton('comptable@le-phare.ci');

    const ancienne = await prisma.anneeScolaire.findFirstOrThrow({
      where: { active: true },
      select: { id: true, ecoleId: true, libelle: true, dateDebut: true, dateFin: true },
    });
    const inscriptionsAvant = await prisma.inscription.findMany({
      where: { anneeScolaireId: ancienne.id },
      select: { id: true, statut: true, dateSortie: true, motif: true, decisionFinAnnee: true },
    });
    const classesAvant = await prisma.classe.findMany({
      where: { anneeScolaireId: ancienne.id },
      orderBy: { nom: 'asc' },
      select: {
        id: true,
        nom: true,
        classeMatieres: { select: { id: true } },
        fraisScolaires: {
          select: {
            montantInscription: true,
            montantScolarite: true,
            echeances: {
              orderBy: { ordre: 'asc' },
              select: { ordre: true, montant: true, dateLimite: true, libelle: true },
            },
          },
        },
      },
    });
    const periodesAvant = await prisma.periode.findMany({
      where: { anneeScolaireId: ancienne.id },
      orderBy: { ordre: 'asc' },
      select: { id: true, nom: true, ordre: true, dateDebut: true, dateFin: true, dateLimiteSaisie: true },
    });
    const nbActifsAvant = inscriptionsAvant.filter((i) => i.statut === 'actif').length;

    let nouvelleAnneeId: string | null = null;
    try {
      // Permissions
      expect((await app.inject({ method: 'GET', url: '/api/pilotage/cloture/apercu', headers: auth(secretaire) })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: '/api/pilotage/cloture/apercu', headers: auth(censeur) })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: '/api/pilotage/cloture/apercu' })).statusCode).toBe(401);

      // Aperçu
      const apercuRes = await app.inject({ method: 'GET', url: '/api/pilotage/cloture/apercu', headers: auth(directeur) });
      expect(apercuRes.statusCode).toBe(200);
      const apercu = apercuRes.json() as Apercu;
      expect(apercu.annee).toMatchObject({ id: ancienne.id, libelle: '2025-2026', active: true, clotureeLe: null });
      expect(apercu.anneeSuivante).toEqual({ libelle: '2026-2027', dateDebut: '2026-09-15', dateFin: '2027-06-30' });
      expect(apercu.classesSuivantes.map((c) => c.nom).sort()).toEqual(classesAvant.map((c) => c.nom).sort());
      expect(apercu.classesSuivantes.every((c) => c.sourceId && c.nom)).toBe(true);
      expect(apercu.periodes).toHaveLength(periodesAvant.length);
      expect(apercu.periodes[0]).toMatchObject({ nom: '1er trimestre', ordre: 1, dateDebut: '2026-10-01', dateFin: '2026-12-19' });
      expect(apercu.periodes[0]!.dateLimiteSaisie).toBe('2026-12-19');
      expect(apercu.eleves).toHaveLength(nbActifsAvant);

      const classe6eA = classesAvant.find((c) => c.nom === '6e A')!;
      const classe5eB = classesAvant.find((c) => c.nom === '5e B')!;
      const classeTleD = classesAvant.find((c) => c.nom === 'Tle D')!;
      const eleves6e = apercu.eleves.filter((e) => e.classe.id === classe6eA.id);
      expect(eleves6e).toHaveLength(8);
      for (const e of eleves6e) {
        if (e.decisionProposee === 'admis' || e.decisionProposee === 'passage_conditionnel') {
          expect(e.reinscrire).toBe(true);
          expect(e.classeCibleId).toBe(classe5eB.id);
        } else if (e.decisionProposee === 'redouble') {
          expect(e.reinscrire).toBe(true);
          expect(e.classeCibleId).toBe(classe6eA.id);
        } else if (e.decisionProposee === 'exclusion') {
          expect(e.reinscrire).toBe(false);
          expect(e.classeCibleId).toBeNull();
        }
      }
      // Aucune classe au niveau suivant de la Tle D : seuls les redoublants sont réinscrits
      for (const e of apercu.eleves.filter((x) => x.classe.id === classeTleD.id)) {
        if (e.decisionProposee === 'redouble') {
          expect(e.classeCibleId).toBe(classeTleD.id);
          expect(e.reinscrire).toBe(true);
        } else {
          expect(e.reinscrire).toBe(false);
          expect(e.classeCibleId).toBeNull();
        }
      }
      // Moyenne annuelle et décision cohérentes
      for (const e of apercu.eleves) {
        if (e.moyenneAnnuelle === null) expect(e.decisionProposee).toBeNull();
        else {
          expect(e.moyenneAnnuelle).toBeGreaterThanOrEqual(0);
          expect(e.moyenneAnnuelle).toBeLessThanOrEqual(20);
          expect(e.decisionProposee).toBeTruthy();
        }
      }

      // Payload : 6e A → 4 admis en 5e B, 1 redoublant en 6e A, 1 exclusion, 1 admis non réinscrit, 1 décision manuelle ;
      // les autres classes ne sont pas réinscrites ; la Tle D est diplômée.
      const elevesPayload = apercu.eleves.map((e) => {
        if (e.classe.id === classe6eA.id) {
          const index = eleves6e.findIndex((x) => x.inscriptionId === e.inscriptionId);
          if (index < 4) return { inscriptionId: e.inscriptionId, decision: 'admis' as const, reinscrire: true, classeCibleId: classe5eB.id };
          if (index === 4) return { inscriptionId: e.inscriptionId, decision: 'redouble' as const, reinscrire: true, classeCibleId: classe6eA.id };
          if (index === 5) return { inscriptionId: e.inscriptionId, decision: 'exclusion' as const, reinscrire: false, classeCibleId: null };
          if (index === 6) return { inscriptionId: e.inscriptionId, decision: 'admis' as const, reinscrire: false, classeCibleId: null };
          return { inscriptionId: e.inscriptionId, decision: null, reinscrire: false, classeCibleId: null };
        }
        if (e.classe.id === classeTleD.id) {
          return { inscriptionId: e.inscriptionId, decision: 'admis' as const, reinscrire: false, classeCibleId: null };
        }
        return { inscriptionId: e.inscriptionId, decision: 'passage_conditionnel' as const, reinscrire: false, classeCibleId: null };
      });

      const poster = (token: string, payload: unknown) =>
        app.inject({ method: 'POST', url: '/api/pilotage/cloture', headers: auth(token), payload: payload as Record<string, unknown> });

      // Refus sans rien modifier
      expect((await poster(secretaire, { anneeSuivante: apercu.anneeSuivante, eleves: [] })).statusCode).toBe(403);
      expect((await poster(censeur, { anneeSuivante: apercu.anneeSuivante, eleves: [] })).statusCode).toBe(403);

      const libelleExistant = await poster(admin, {
        anneeSuivante: { libelle: '2025-2026', dateDebut: '2026-09-15', dateFin: '2027-06-30' },
        eleves: [],
      });
      expect(libelleExistant.statusCode).toBe(409);
      expect(libelleExistant.json()).toMatchObject({ error: { code: 'ANNEE_EXISTANTE' } });

      const sansClasse = await poster(admin, {
        anneeSuivante: apercu.anneeSuivante,
        eleves: [{ inscriptionId: elevesPayload[0]!.inscriptionId, decision: 'admis', reinscrire: true }],
      });
      expect(sansClasse.statusCode).toBe(400);
      expect(sansClasse.json()).toMatchObject({ error: { code: 'VALIDATION' } });

      const classeSansReinscription = await poster(admin, {
        anneeSuivante: apercu.anneeSuivante,
        eleves: [{ inscriptionId: elevesPayload[0]!.inscriptionId, reinscrire: false, classeCibleId: classe5eB.id }],
      });
      expect(classeSansReinscription.statusCode).toBe(400);

      const eleveEnDouble = await poster(admin, {
        anneeSuivante: apercu.anneeSuivante,
        eleves: [
          { inscriptionId: elevesPayload[0]!.inscriptionId, reinscrire: false },
          { inscriptionId: elevesPayload[0]!.inscriptionId, reinscrire: false },
        ],
      });
      expect(eleveEnDouble.statusCode).toBe(400);

      const datesInversees = await poster(admin, {
        anneeSuivante: { libelle: '2026-2027', dateDebut: '2027-06-30', dateFin: '2026-09-15' },
        eleves: [],
      });
      expect(datesInversees.statusCode).toBe(400);

      const inscriptionInconnue = await poster(admin, {
        anneeSuivante: apercu.anneeSuivante,
        eleves: [{ inscriptionId: 'inconnue', decision: 'admis', reinscrire: false }],
      });
      expect(inscriptionInconnue.statusCode).toBe(400);
      expect(inscriptionInconnue.json()).toMatchObject({ error: { code: 'INSCRIPTION_INVALIDE' } });

      const classeInconnue = await poster(admin, {
        anneeSuivante: apercu.anneeSuivante,
        eleves: [{ inscriptionId: elevesPayload[0]!.inscriptionId, decision: 'admis', reinscrire: true, classeCibleId: 'inconnue' }],
      });
      expect(classeInconnue.statusCode).toBe(400);
      expect(classeInconnue.json()).toMatchObject({ error: { code: 'CLASSE_INVALIDE' } });

      // Rien n'a bougé
      expect((await prisma.anneeScolaire.findUniqueOrThrow({ where: { id: ancienne.id }, select: { active: true, clotureeLe: true } }))).toMatchObject({ active: true, clotureeLe: null });
      expect(await prisma.anneeScolaire.count({ where: { ecoleId: ancienne.ecoleId, libelle: '2026-2027' } })).toBe(0);

      // Clôture effective
      const cloture = await poster(directeur, { anneeSuivante: apercu.anneeSuivante, eleves: elevesPayload });
      expect(cloture.statusCode).toBe(201);
      const resultat = cloture.json() as {
        anneeCloturee: { id: string; libelle: string };
        anneeSuivante: { id: string; libelle: string; dateDebut: string; dateFin: string };
        classesClonnees: number;
        periodesCreees: number;
        reinscrits: number;
        nonReinscrits: number;
      };
      nouvelleAnneeId = resultat.anneeSuivante.id;
      expect(resultat.anneeCloturee).toEqual({ id: ancienne.id, libelle: '2025-2026' });
      expect(resultat.anneeSuivante).toMatchObject({ libelle: '2026-2027', dateDebut: '2026-09-15', dateFin: '2027-06-30' });
      expect(resultat.classesClonnees).toBe(classesAvant.length);
      expect(resultat.periodesCreees).toBe(periodesAvant.length);
      expect(resultat.reinscrits).toBe(5);
      expect(resultat.nonReinscrits).toBe(elevesPayload.length - 5);

      // Années
      expect(await prisma.anneeScolaire.findUniqueOrThrow({ where: { id: ancienne.id }, select: { active: true, clotureeLe: true } })).toMatchObject({ active: false });
      const clotureeLe = (await prisma.anneeScolaire.findUniqueOrThrow({ where: { id: ancienne.id }, select: { clotureeLe: true } })).clotureeLe;
      expect(clotureeLe).not.toBeNull();
      const nouvelle = await prisma.anneeScolaire.findUniqueOrThrow({
        where: { id: nouvelleAnneeId },
        select: { active: true, libelle: true, dateDebut: true, dateFin: true },
      });
      expect(nouvelle).toMatchObject({ active: true, libelle: '2026-2027' });
      expect(nouvelle.dateDebut.toISOString().slice(0, 10)).toBe('2026-09-15');
      expect(nouvelle.dateFin.toISOString().slice(0, 10)).toBe('2027-06-30');

      // Classes, matières, frais et échéances clonés (dates +1 an)
      const classesNouvelles = await prisma.classe.findMany({
        where: { anneeScolaireId: nouvelleAnneeId },
        orderBy: { nom: 'asc' },
        select: {
          id: true,
          nom: true,
          niveauId: true,
          classeMatieres: { select: { matiereId: true, coefficient: true, enseignantId: true } },
          fraisScolaires: {
            select: {
              montantInscription: true,
              montantScolarite: true,
              echeances: { orderBy: { ordre: 'asc' }, select: { ordre: true, libelle: true, montant: true, dateLimite: true } },
            },
          },
        },
      });
      expect(classesNouvelles.map((c) => c.nom)).toEqual(classesAvant.map((c) => c.nom));
      for (const [index, avant] of classesAvant.entries()) {
        const apres = classesNouvelles[index]!;
        expect(apres.classeMatieres).toHaveLength(avant.classeMatieres.length);
        expect(apres.fraisScolaires).toHaveLength(avant.fraisScolaires.length);
        const fraisAvant = avant.fraisScolaires[0]!;
        const fraisApres = apres.fraisScolaires[0]!;
        expect(Number(fraisApres.montantInscription)).toBe(Number(fraisAvant.montantInscription));
        expect(Number(fraisApres.montantScolarite)).toBe(Number(fraisAvant.montantScolarite));
        expect(fraisApres.echeances).toHaveLength(fraisAvant.echeances.length);
        for (const [i, echeanceAvant] of fraisAvant.echeances.entries()) {
          const echeanceApres = fraisApres.echeances[i]!;
          expect(echeanceApres.ordre).toBe(echeanceAvant.ordre);
          expect(echeanceApres.libelle).toBe(echeanceAvant.libelle);
          expect(Number(echeanceApres.montant)).toBe(Number(echeanceAvant.montant));
          expect(echeanceApres.dateLimite.toISOString().slice(0, 10)).toBe(
            decalerDateUnAn(echeanceAvant.dateLimite).toISOString().slice(0, 10),
          );
        }
      }

      // Périodes clonées, non verrouillées
      const periodesNouvelles = await prisma.periode.findMany({
        where: { anneeScolaireId: nouvelleAnneeId },
        orderBy: { ordre: 'asc' },
        select: { nom: true, ordre: true, dateDebut: true, dateFin: true, verrouillee: true, coefficient: true },
      });
      expect(periodesNouvelles).toHaveLength(periodesAvant.length);
      expect(periodesNouvelles[0]).toMatchObject({ nom: '1er trimestre', ordre: 1, verrouillee: false });
      expect(periodesNouvelles[0]!.dateDebut!.toISOString().slice(0, 10)).toBe('2026-10-01');

      // Inscriptions de l'année suivante
      const inscriptionsNouvelles = await prisma.inscription.findMany({
        where: { anneeScolaireId: nouvelleAnneeId },
        select: { eleveId: true, statut: true, dateEntree: true, classe: { select: { nom: true } } },
      });
      expect(inscriptionsNouvelles).toHaveLength(5);
      expect(inscriptionsNouvelles.every((i) => i.statut === 'actif')).toBe(true);
      expect(inscriptionsNouvelles.every((i) => i.dateEntree.toISOString().slice(0, 10) === '2026-09-15')).toBe(true);
      expect(inscriptionsNouvelles.filter((i) => i.classe.nom === '5e B')).toHaveLength(4);
      expect(inscriptionsNouvelles.filter((i) => i.classe.nom === '6e A')).toHaveLength(1);

      // Décisions archivées et statuts de sortie
      const inscriptionsAnciennes = await prisma.inscription.findMany({
        where: { anneeScolaireId: ancienne.id },
        select: { id: true, statut: true, dateSortie: true, motif: true, decisionFinAnnee: true },
      });
      const parId = new Map(inscriptionsAnciennes.map((i) => [i.id, i]));
      const exclu = elevesPayload.find((e) => e.decision === 'exclusion')!;
      expect(parId.get(exclu.inscriptionId)).toMatchObject({ statut: 'exclu', decisionFinAnnee: 'exclusion' });
      expect(parId.get(exclu.inscriptionId)!.dateSortie?.toISOString().slice(0, 10)).toBe('2026-06-30');
      expect(parId.get(exclu.inscriptionId)!.motif).toBeTruthy();

      const nbTle = apercu.eleves.filter((e) => e.classe.id === classeTleD.id).length;
      const diplomes = inscriptionsAnciennes.filter((i) => i.statut === 'diplome');
      expect(diplomes).toHaveLength(nbTle);
      expect(diplomes.every((i) => i.decisionFinAnnee === 'admis' && i.dateSortie !== null && i.motif)).toBe(true);

      const admisPartiIndex = 6;
      const admisParti = eleves6e[admisPartiIndex]!;
      expect(parId.get(admisParti.inscriptionId)).toMatchObject({ statut: 'actif', decisionFinAnnee: 'admis' });
      const redoublant = eleves6e[4]!;
      expect(parId.get(redoublant.inscriptionId)).toMatchObject({ statut: 'actif', decisionFinAnnee: 'redouble' });

      // Le nouvel aperçu décrit l'année suivante
      const apercuApres = await app.inject({ method: 'GET', url: '/api/pilotage/cloture/apercu', headers: auth(directeur) });
      expect(apercuApres.statusCode).toBe(200);
      const apres = apercuApres.json() as Apercu;
      expect(apres.annee).toMatchObject({ id: nouvelleAnneeId, libelle: '2026-2027' });
      expect(apres.anneeSuivante.libelle).toBe('2027-2028');
      expect(apres.eleves).toHaveLength(5);
      expect(apres.eleves.every((e) => e.moyenneAnnuelle === null && e.decisionProposee === null)).toBe(true);
      expect(apres.eleves.filter((e) => e.classe.nom === '5e B')).toHaveLength(4);

      // Archives de l'année clôturée + bulletin réimprimable
      const archives = await app.inject({ method: 'GET', url: `/api/pilotage/archives?anneeId=${ancienne.id}`, headers: auth(directeur) });
      expect(archives.statusCode).toBe(200);
      const corpsArchives = archives.json() as {
        annee: { id: string; clotureeLe: string | null };
        peutImprimerBulletins: boolean;
        classes: Array<{ id: string; nom: string; effectif: number }>;
        periodes: Array<{ id: string; nom: string }>;
      };
      expect(corpsArchives.annee.clotureeLe).not.toBeNull();
      expect(corpsArchives.peutImprimerBulletins).toBe(true);
      expect(corpsArchives.classes.find((c) => c.id === classe6eA.id)?.effectif).toBe(7);
      expect(corpsArchives.periodes).toHaveLength(periodesAvant.length);

      const archivesComptable = await app.inject({ method: 'GET', url: `/api/pilotage/archives?anneeId=${ancienne.id}`, headers: auth(comptable) });
      expect(archivesComptable.statusCode).toBe(200);
      expect((archivesComptable.json() as { peutImprimerBulletins: boolean }).peutImprimerBulletins).toBe(false);

      const bulletinPdf = await app.inject({
        method: 'GET',
        url: `/api/bulletins/classe/${classe6eA.id}/pdf?periodeId=${periodesAvant[0]!.id}`,
        headers: auth(directeur),
      });
      expect(bulletinPdf.statusCode).toBe(200);
      expect(bulletinPdf.headers['content-type']).toContain('application/pdf');
      expect(bulletinPdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');

      // Statistiques de l'année archivée (les élèves sortis ne comptent plus dans l'effectif actif)
      const statsArchivees = await app.inject({ method: 'GET', url: `/api/pilotage/statistiques?anneeId=${ancienne.id}`, headers: auth(directeur) });
      expect(statsArchivees.statusCode).toBe(200);
      const corpsArchive = statsArchivees.json() as StatistiquesBody;
      expect(corpsArchive.annee).toMatchObject({ id: ancienne.id, active: false });
      expect(corpsArchive.effectifs.total).toBe(nbActifsAvant - nbTle - 1);
      expect(corpsArchive.impayes.disponible).toBe(false);
      expect(corpsArchive.impayes.liste).toHaveLength(0);
      const reussite6eArchivee = corpsArchive.reussite.parClasse.find((c) => c.classeId === classe6eA.id);
      expect(reussite6eArchivee?.effectif).toBe(7);
      expect(reussite6eArchivee?.evalues).toBeGreaterThan(0);
    } finally {
      if (nouvelleAnneeId) {
        const frais = await prisma.fraisScolaire.findMany({ where: { anneeScolaireId: nouvelleAnneeId }, select: { id: true } });
        const classesNouvelles = await prisma.classe.findMany({ where: { anneeScolaireId: nouvelleAnneeId }, select: { id: true } });
        await prisma.inscription.deleteMany({ where: { anneeScolaireId: nouvelleAnneeId } });
        await prisma.echeance.deleteMany({ where: { fraisScolaireId: { in: frais.map((f) => f.id) } } });
        await prisma.fraisScolaire.deleteMany({ where: { anneeScolaireId: nouvelleAnneeId } });
        await prisma.classeMatiere.deleteMany({ where: { classeId: { in: classesNouvelles.map((c) => c.id) } } });
        await prisma.classe.deleteMany({ where: { anneeScolaireId: nouvelleAnneeId } });
        await prisma.periode.deleteMany({ where: { anneeScolaireId: nouvelleAnneeId } });
        await prisma.anneeScolaire.deleteMany({ where: { id: nouvelleAnneeId } });
      }
      await prisma.anneeScolaire.updateMany({ where: { id: ancienne.id }, data: { active: true, clotureeLe: null } });
      for (const avant of inscriptionsAvant) {
        await prisma.inscription.update({
          where: { id: avant.id },
          data: { statut: avant.statut, dateSortie: avant.dateSortie, motif: avant.motif, decisionFinAnnee: avant.decisionFinAnnee },
        });
      }
    }
  });
});

describe('Phase 6.5 : états financiers', () => {
  interface LigneSituationTest {
    eleveId: string;
    montantDu: number;
    paye: number;
    solde: number;
    statut: string;
    classe: { id: string; nom: string } | null;
  }

  async function chargerSituationComplete(token: string): Promise<LigneSituationTest[]> {
    const res = await app.inject({ method: 'GET', url: '/api/finance/situation?pageSize=100', headers: auth(token) });
    expect(res.statusCode).toBe(200);
    return (res.json() as { data: LigneSituationTest[] }).data;
  }

  it('seuil de recouvrement : cohérent avec la situation, filtres et rôles', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const lignes = await chargerSituationComplete(directeur);
    expect(lignes.length).toBeGreaterThanOrEqual(32);

    // Seuil 100 % : tous les élèves dont le payé est inférieur au net à payer
    const attendus = lignes
      .filter((l) => l.paye < l.montantDu - 0.005)
      .map((l) => l.eleveId)
      .sort();
    const res = await app.inject({
      method: 'GET',
      url: '/api/finance/etats/sous-seuil?mode=pourcentage&seuil=100',
      headers: auth(directeur),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      mode: string;
      seuil: number;
      effectif: number;
      nbSousSeuil: number;
      montantDuTotal: number;
      payeTotal: number;
      resteTotal: number;
      data: Array<{
        eleveId: string;
        matricule: string;
        pourcentage: number;
        montantDu: number;
        paye: number;
        reste: number;
        classe: { id: string; nom: string };
        cycle: { id: string; libelle: string } | null;
        tuteur: { nom: string; telephone: string | null } | null;
      }>;
    };
    expect(body).toMatchObject({ mode: 'pourcentage', seuil: 100 });
    expect(body.effectif).toBe(lignes.length);
    expect(body.nbSousSeuil).toBe(body.data.length);
    expect(body.data.map((d) => d.eleveId).sort()).toEqual(attendus);
    expect(body.data.length).toBeGreaterThan(0);
    for (const ligne of body.data) {
      expect(ligne.pourcentage).toBeLessThan(100);
      expect(ligne.paye).toBeLessThan(ligne.montantDu);
      expect(ligne.reste).toBeGreaterThanOrEqual(0);
      expect(ligne.matricule).toBeTruthy();
    }
    for (let i = 1; i < body.data.length; i += 1) {
      expect(body.data[i - 1]!.pourcentage).toBeLessThanOrEqual(body.data[i]!.pourcentage);
    }
    expect(Math.abs(body.montantDuTotal - body.data.reduce((s, l) => s + l.montantDu, 0))).toBeLessThan(0.05);
    expect(Math.abs(body.resteTotal - body.data.reduce((s, l) => s + l.reste, 0))).toBeLessThan(0.05);

    // Seuil 0 % : personne n'est en dessous
    const zero = await app.inject({
      method: 'GET',
      url: '/api/finance/etats/sous-seuil?mode=pourcentage&seuil=0',
      headers: auth(directeur),
    });
    expect((zero.json() as { nbSousSeuil: number }).nbSousSeuil).toBe(0);

    // Mode montant : payé < 300 000
    const parMontant = await app.inject({
      method: 'GET',
      url: '/api/finance/etats/sous-seuil?mode=montant&seuil=300000',
      headers: auth(directeur),
    });
    const bodyMontant = parMontant.json() as { mode: string; data: Array<{ eleveId: string; paye: number }> };
    expect(bodyMontant.mode).toBe('montant');
    const attendusMontant = lignes
      .filter((l) => l.paye < 300000 - 0.001)
      .map((l) => l.eleveId)
      .sort();
    expect(bodyMontant.data.map((d) => d.eleveId).sort()).toEqual(attendusMontant);
    for (const ligne of bodyMontant.data) expect(ligne.paye).toBeLessThan(300000);

    // Filtre par classe : 6e A (8 élèves actifs)
    const classe6e = lignes.find((l) => l.classe?.nom === '6e A')!.classe!.id;
    const parClasse = await app.inject({
      method: 'GET',
      url: `/api/finance/etats/sous-seuil?mode=pourcentage&seuil=100&classeId=${classe6e}`,
      headers: auth(directeur),
    });
    const bodyClasse = parClasse.json() as { effectif: number; data: Array<{ classe: { id: string } }> };
    expect(bodyClasse.effectif).toBe(8);
    expect(bodyClasse.data.every((d) => d.classe.id === classe6e)).toBe(true);

    // Filtre par cycle
    const classeInfo = await prisma.classe.findFirstOrThrow({
      where: { id: classe6e },
      select: { niveau: { select: { cycleId: true } } },
    });
    const parCycle = await app.inject({
      method: 'GET',
      url: `/api/finance/etats/sous-seuil?mode=pourcentage&seuil=100&cycleId=${classeInfo.niveau.cycleId}`,
      headers: auth(directeur),
    });
    const bodyCycle = parCycle.json() as { effectif: number; data: Array<{ cycle: { id: string } | null }> };
    expect(bodyCycle.effectif).toBeGreaterThan(0);
    expect(bodyCycle.data.every((d) => d.cycle?.id === classeInfo.niveau.cycleId)).toBe(true);

    // Rôles : personnel autorisé, parents / élèves / enseignants refusés
    for (const email of ['comptable@le-phare.ci', 'secretaire@le-phare.ci']) {
      const token = await jeton(email);
      expect((await app.inject({ method: 'GET', url: '/api/finance/etats/sous-seuil', headers: auth(token) })).statusCode, email).toBe(200);
    }
    for (const email of ['parent1@le-phare.ci', 'eleve1@le-phare.ci', 'prof.maths@le-phare.ci', 'censeur@le-phare.ci']) {
      const token = await jeton(email);
      expect((await app.inject({ method: 'GET', url: '/api/finance/etats/sous-seuil', headers: auth(token) })).statusCode, email).toBe(403);
    }
    expect((await app.inject({ method: 'GET', url: '/api/finance/etats/sous-seuil' })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'GET', url: '/api/finance/etats/sous-seuil?seuil=-5', headers: auth(directeur) })).statusCode,
    ).toBe(400);
  });

  it('état des frais d’inscription par classe et total', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const annee = await prisma.anneeScolaire.findFirstOrThrow({ where: { active: true }, select: { id: true, ecoleId: true } });
    const [inscriptions, frais, paiements] = await Promise.all([
      prisma.inscription.findMany({
        where: { ecoleId: annee.ecoleId, anneeScolaireId: annee.id, statut: 'actif' },
        select: { eleveId: true, classeId: true },
      }),
      prisma.fraisScolaire.findMany({
        where: { ecoleId: annee.ecoleId, anneeScolaireId: annee.id },
        select: { classeId: true, montantInscription: true },
      }),
      prisma.paiement.findMany({
        where: { ecoleId: annee.ecoleId, anneeScolaireId: annee.id, statut: 'valide', type: 'inscription' },
        select: { eleveId: true, montant: true },
      }),
    ]);
    const fraisParClasse = new Map(frais.map((f) => [f.classeId, Number(f.montantInscription)]));
    const elevesActifs = new Set(inscriptions.map((i) => i.eleveId));
    const duAttendu = inscriptions.reduce((s, i) => s + (fraisParClasse.get(i.classeId) ?? 0), 0);
    const encaisseAttendue = paiements
      .filter((p) => elevesActifs.has(p.eleveId))
      .reduce((s, p) => s + Number(p.montant), 0);

    const res = await app.inject({ method: 'GET', url: '/api/finance/etats/inscriptions', headers: auth(directeur) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      classes: Array<{ classeId: string; effectif: number; du: number; encaisse: number; reste: number; taux: number | null }>;
      total: { effectif: number; du: number; encaisse: number; reste: number; taux: number | null };
    };
    expect(body.total.effectif).toBe(inscriptions.length);
    expect(Math.abs(body.total.du - duAttendu)).toBeLessThan(0.05);
    expect(Math.abs(body.total.encaisse - encaisseAttendue)).toBeLessThan(0.05);
    expect(Math.abs(body.total.reste - Math.max(0, duAttendu - encaisseAttendue))).toBeLessThan(0.05);
    expect(body.total.du).toBeGreaterThan(0);
    expect(body.classes.length).toBeGreaterThanOrEqual(4);
    expect(Math.abs(body.classes.reduce((s, c) => s + c.du, 0) - body.total.du)).toBeLessThan(0.05);
    expect(Math.abs(body.classes.reduce((s, c) => s + c.encaisse, 0) - body.total.encaisse)).toBeLessThan(0.05);
    for (const classe of body.classes) {
      expect(classe.effectif).toBeGreaterThan(0);
      expect(classe.reste).toBeGreaterThanOrEqual(0);
      expect(classe.taux === null || (classe.taux >= 0 && classe.taux <= 100)).toBe(true);
    }

    // Filtre par classe
    const classe6e = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaireId: annee.id },
      select: { id: true },
    });
    const filtre = await app.inject({
      method: 'GET',
      url: `/api/finance/etats/inscriptions?classeId=${classe6e.id}`,
      headers: auth(directeur),
    });
    const bodyFiltre = filtre.json() as { classes: Array<{ classeId: string }>; total: { effectif: number } };
    expect(bodyFiltre.classes).toHaveLength(1);
    expect(bodyFiltre.classes[0]!.classeId).toBe(classe6e.id);
    expect(bodyFiltre.total.effectif).toBe(8);

    const parent = await jeton('parent1@le-phare.ci');
    expect((await app.inject({ method: 'GET', url: '/api/finance/etats/inscriptions', headers: auth(parent) })).statusCode).toBe(403);
  });

  it('bilan des écolages par cycle, cohérent avec la situation', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const situation = await app.inject({ method: 'GET', url: '/api/finance/situation?pageSize=5', headers: auth(directeur) });
    const statistiques = (situation.json() as {
      statistiques: { factureTotale: number; remisesTotales: number; montantDuTotal: number; encaisse: number; reste: number };
    }).statistiques;
    const lignes = await chargerSituationComplete(directeur);
    const attendus = lignes
      .filter((l) => l.paye < l.montantDu - 0.005)
      .map((l) => l.eleveId)
      .sort();

    const res = await app.inject({ method: 'GET', url: '/api/finance/etats/par-cycle', headers: auth(directeur) });
    expect(res.statusCode).toBe(200);
    interface TotauxTest { facture: number; remise: number; montantDu: number; encaisse: number; reste: number; taux: number | null }
    const body = res.json() as {
      cycles: Array<TotauxTest & { cycleId: string; libelle: string; niveaux: Array<TotauxTest & { niveauId: string; libelle: string; classes: Array<TotauxTest & { classeId: string; nom: string; effectif: number }> }> }>;
      total: TotauxTest & { effectif: number };
    };
    expect(body.cycles.length).toBeGreaterThanOrEqual(1);
    expect(body.total.facture).toBe(statistiques.factureTotale);
    expect(body.total.remise).toBe(statistiques.remisesTotales);
    expect(body.total.montantDu).toBe(statistiques.montantDuTotal);
    expect(body.total.encaisse).toBe(statistiques.encaisse);
    expect(body.total.reste).toBe(statistiques.reste);
    expect(body.total.effectif).toBe(lignes.length);
    const toutesClasses = body.cycles.flatMap((c) => c.niveaux.flatMap((n) => n.classes));
    expect(toutesClasses.length).toBeGreaterThanOrEqual(4);
    expect(Math.abs(toutesClasses.reduce((s, c) => s + c.facture, 0) - body.total.facture)).toBeLessThan(0.05);
    for (const cycle of body.cycles) {
      expect(cycle.libelle).toBeTruthy();
      expect(cycle.niveaux.length).toBeGreaterThanOrEqual(1);
      expect(Math.abs(cycle.niveaux.reduce((s, n) => s + n.encaisse, 0) - cycle.encaisse)).toBeLessThan(0.05);
      for (const niveau of cycle.niveaux) {
        expect(Math.abs(niveau.classes.reduce((s, c) => s + c.montantDu, 0) - niveau.montantDu)).toBeLessThan(0.05);
      }
    }
    const sixieme = toutesClasses.find((c) => c.nom === '6e A');
    expect(sixieme).toMatchObject({ effectif: 8 });

    // Filtre par cycle
    const cycleId = body.cycles[0]!.cycleId;
    const filtre = await app.inject({ method: 'GET', url: `/api/finance/etats/par-cycle?cycleId=${cycleId}`, headers: auth(directeur) });
    const bodyFiltre = filtre.json() as { cycles: Array<{ cycleId: string }>; total: { effectif: number } };
    expect(bodyFiltre.cycles).toHaveLength(1);
    expect(bodyFiltre.cycles[0]!.cycleId).toBe(cycleId);
    expect(JSON.stringify(bodyFiltre.total.effectif)).toBeTruthy();
    // cohérence du filtre avec le seuil sous-seuil (le total ne doit pas être vide)
    expect(attendus.length).toBeGreaterThan(0);
  });

  it('journal de caisse du jour : encaissements, annulations et modes', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const annee = await prisma.anneeScolaire.findFirstOrThrow({ where: { active: true }, select: { id: true, ecoleId: true } });
    const echantillon = await prisma.paiement.findFirstOrThrow({
      where: { ecoleId: annee.ecoleId, anneeScolaireId: annee.id, statut: 'valide' },
      orderBy: { datePaiement: 'desc' },
      select: { datePaiement: true },
    });
    const date = echantillon.datePaiement.toISOString().slice(0, 10);
    const where = { ecoleId: annee.ecoleId, anneeScolaireId: annee.id, datePaiement: echantillon.datePaiement };
    const [valides, annules] = await Promise.all([
      prisma.paiement.findMany({ where: { ...where, statut: 'valide' }, select: { montant: true, mode: true } }),
      prisma.paiement.findMany({ where: { ...where, statut: 'annule' }, select: { montant: true } }),
    ]);
    const totalValide = valides.reduce((s, p) => s + Number(p.montant), 0);
    const totalAnnule = annules.reduce((s, p) => s + Number(p.montant), 0);

    const res = await app.inject({ method: 'GET', url: `/api/finance/etats/caisse?date=${date}`, headers: auth(directeur) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      date: string;
      encaissements: { nb: number; montant: number };
      annulations: { nb: number; montant: number };
      net: number;
      parMode: Array<{ mode: string; nbEncaisse: number; montantEncaisse: number; net: number }>;
      journal: Array<{ recuNumero: string; montant: number; statut: string; eleve: { nom: string; prenom: string }; mode: string }>;
    };
    expect(body.date).toBe(date);
    expect(body.encaissements.nb).toBe(valides.length);
    expect(Math.abs(body.encaissements.montant - totalValide)).toBeLessThan(0.05);
    expect(body.annulations.nb).toBe(annules.length);
    expect(Math.abs(body.annulations.montant - totalAnnule)).toBeLessThan(0.05);
    expect(Math.abs(body.net - (totalValide - totalAnnule))).toBeLessThan(0.05);
    expect(body.journal).toHaveLength(valides.length + annules.length);
    expect(Math.abs(body.parMode.reduce((s, m) => s + m.montantEncaisse, 0) - totalValide)).toBeLessThan(0.05);
    expect(new Set(body.parMode.map((m) => m.mode)).size).toBe(new Set(valides.map((p) => p.mode)).size);
    expect(body.journal[0]?.recuNumero).toMatch(/^REC-\d{4}-\d{5}$/);

    const vide = await app.inject({ method: 'GET', url: '/api/finance/etats/caisse?date=2001-01-01', headers: auth(directeur) });
    expect(vide.statusCode).toBe(200);
    expect(vide.json()).toMatchObject({ encaissements: { nb: 0, montant: 0 }, annulations: { nb: 0, montant: 0 }, net: 0, journal: [] });

    expect((await app.inject({ method: 'GET', url: '/api/finance/etats/caisse?date=pas-une-date', headers: auth(directeur) })).statusCode).toBe(400);
    const secretaire = await jeton('secretaire@le-phare.ci');
    expect((await app.inject({ method: 'GET', url: `/api/finance/etats/caisse?date=${date}`, headers: auth(secretaire) })).statusCode).toBe(200);
    const parent = await jeton('parent1@le-phare.ci');
    expect((await app.inject({ method: 'GET', url: `/api/finance/etats/caisse?date=${date}`, headers: auth(parent) })).statusCode).toBe(403);
  });
});

describe('Phase 6.5 : paramétrage de l’établissement', () => {
  it('identité de l’école modifiable par le directeur, validée et protégée', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const lecture = await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(directeur) });
    expect(lecture.statusCode).toBe(200);
    const avant = (lecture.json() as {
      ecole: {
        nom: string; adresse: string | null; ville: string | null; pays: string; devise: string;
        telephone: string | null; email: string | null; dateCartes: string | null;
      };
    }).ecole;

    // Validation et rôles (avant toute modification)
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement', headers: auth(directeur), payload: { nom: 'A' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement', headers: auth(directeur), payload: { email: 'pas-un-email' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement', headers: auth(directeur), payload: { dateCartes: '01-02-2026' } })).statusCode).toBe(400);
    for (const email of ['parent1@le-phare.ci', 'prof.maths@le-phare.ci', 'comptable@le-phare.ci', 'secretaire@le-phare.ci']) {
      const token = await jeton(email);
      const refus = await app.inject({ method: 'PUT', url: '/api/etablissement', headers: auth(token), payload: { ville: 'Interdit' } });
      expect(refus.statusCode, email).toBe(403);
    }
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement', payload: { ville: 'Anonyme' } })).statusCode).toBe(401);

    // Modification, relecture et journalisation, puis restauration garantie de l'état initial
    let maj!: { ville: string; telephone: string; dateCartes: string; devise: string; nom: string };
    let reluEcole!: { ville: string; dateCartes: string };
    let journal: { entite: string } | null = null;
    try {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/etablissement',
        headers: auth(directeur),
        payload: { ville: 'Bouaké', telephone: '+225 27 00 00 00 01', dateCartes: '2026-02-01', devise: 'xof' },
      });
      expect(res.statusCode).toBe(200);
      maj = (res.json() as { ecole: { ville: string; telephone: string; dateCartes: string; devise: string; nom: string } }).ecole;

      const relu = await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(directeur) });
      reluEcole = (relu.json() as { ecole: { ville: string; dateCartes: string } }).ecole;

      journal = await prisma.journalAudit.findFirst({
        where: { ecoleId: (await prisma.ecole.findFirstOrThrow({ select: { id: true } })).id, action: 'ecole.modifier' },
        orderBy: { createdAt: 'desc' },
        select: { entite: true },
      });
    } finally {
      await app.inject({
        method: 'PUT',
        url: '/api/etablissement',
        headers: auth(directeur),
        payload: {
          nom: avant.nom, adresse: avant.adresse, ville: avant.ville, pays: avant.pays, devise: avant.devise,
          telephone: avant.telephone, email: avant.email, dateCartes: avant.dateCartes,
        },
      });
    }
    expect(maj).toMatchObject({ ville: 'Bouaké', telephone: '+225 27 00 00 00 01', dateCartes: '2026-02-01', devise: 'XOF', nom: avant.nom });
    expect(reluEcole).toMatchObject({ ville: 'Bouaké', dateCartes: '2026-02-01' });
    expect(journal).toMatchObject({ entite: 'Ecole' });

    const apres = await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(directeur) });
    expect((apres.json() as { ecole: { ville: string | null; dateCartes: string | null } }).ecole).toMatchObject({
      ville: avant.ville,
      dateCartes: avant.dateCartes,
    });
  });

  it('référentiel : cycles, niveaux et séries gérables par le directeur', async () => {
    const directeur = await jeton('directeur@le-phare.ci');

    const c1 = await app.inject({ method: 'POST', url: '/api/referentiel/cycles', headers: auth(directeur), payload: { code: 'tst', libelle: 'Cycle de test' } });
    expect(c1.statusCode).toBe(201);
    const cycle = c1.json() as { id: string; code: string; libelle: string };
    expect(cycle).toMatchObject({ code: 'TST', libelle: 'Cycle de test' });
    expect((await app.inject({ method: 'POST', url: '/api/referentiel/cycles', headers: auth(directeur), payload: { code: 'TST', libelle: 'Doublon' } })).statusCode).toBe(409);

    const n1 = await app.inject({ method: 'POST', url: '/api/referentiel/niveaux', headers: auth(directeur), payload: { libelle: 'Niveau test', cycleId: cycle.id } });
    expect(n1.statusCode).toBe(201);
    const niveau = n1.json() as { id: string; ordre: number; cycleId: string; nbClasses: number; nbSeries: number };
    expect(niveau).toMatchObject({ cycleId: cycle.id, nbClasses: 0, nbSeries: 0 });
    expect(niveau.ordre).toBeGreaterThan(0);
    expect((await app.inject({ method: 'POST', url: '/api/referentiel/niveaux', headers: auth(directeur), payload: { libelle: 'Niveau test', cycleId: cycle.id } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: '/api/referentiel/niveaux', headers: auth(directeur), payload: { libelle: 'X', cycleId: 'inconnu' } })).statusCode).toBe(400);

    const s1 = await app.inject({ method: 'POST', url: '/api/referentiel/series', headers: auth(directeur), payload: { code: 'z', libelle: 'Série test', niveauId: niveau.id } });
    expect(s1.statusCode).toBe(201);
    const serie = s1.json() as { id: string; code: string; niveauId: string };
    expect(serie).toMatchObject({ code: 'Z', niveauId: niveau.id });
    expect((await app.inject({ method: 'POST', url: '/api/referentiel/series', headers: auth(directeur), payload: { code: 'Z', niveauId: niveau.id } })).statusCode).toBe(409);

    const majCycle = await app.inject({ method: 'PATCH', url: `/api/referentiel/cycles/${cycle.id}`, headers: auth(directeur), payload: { libelle: 'Cycle de test modifié' } });
    expect(majCycle.statusCode).toBe(200);
    expect((majCycle.json() as { libelle: string }).libelle).toBe('Cycle de test modifié');
    const majNiveau = await app.inject({ method: 'PATCH', url: `/api/referentiel/niveaux/${niveau.id}`, headers: auth(directeur), payload: { libelle: 'Niveau test 2', ordre: 90 } });
    expect(majNiveau.statusCode).toBe(200);
    expect(majNiveau.json()).toMatchObject({ libelle: 'Niveau test 2', ordre: 90 });
    const majSerie = await app.inject({ method: 'PATCH', url: `/api/referentiel/series/${serie.id}`, headers: auth(directeur), payload: { libelle: 'Série test 2' } });
    expect(majSerie.statusCode).toBe(200);
    expect((majSerie.json() as { libelle: string }).libelle).toBe('Série test 2');

    const ref = await app.inject({ method: 'GET', url: '/api/referentiel', headers: auth(directeur) });
    expect(ref.statusCode).toBe(200);
    const body = ref.json() as {
      cycles: Array<{ id: string; nbNiveaux: number }>;
      niveaux: Array<{ id: string; nbSeries: number; cycle: { id: string } }>;
      series: Array<{ id: string; nbClasses: number }>;
    };
    expect(body.cycles.find((c) => c.id === cycle.id)).toMatchObject({ nbNiveaux: 1 });
    expect(body.niveaux.find((n) => n.id === niveau.id)).toMatchObject({ nbSeries: 1, cycle: { id: cycle.id } });
    expect(body.series.find((s) => s.id === serie.id)).toMatchObject({ nbClasses: 0 });

    // Suppression protégée tant que des enfants existent
    expect((await app.inject({ method: 'DELETE', url: `/api/referentiel/cycles/${cycle.id}`, headers: auth(directeur) })).statusCode).toBe(409);
    expect((await app.inject({ method: 'DELETE', url: `/api/referentiel/niveaux/${niveau.id}`, headers: auth(directeur) })).statusCode).toBe(409);
    expect((await app.inject({ method: 'DELETE', url: `/api/referentiel/series/${serie.id}`, headers: auth(directeur) })).statusCode).toBe(204);
    expect((await app.inject({ method: 'DELETE', url: `/api/referentiel/niveaux/${niveau.id}`, headers: auth(directeur) })).statusCode).toBe(204);
    expect((await app.inject({ method: 'DELETE', url: `/api/referentiel/cycles/${cycle.id}`, headers: auth(directeur) })).statusCode).toBe(204);

    // Rôles
    const prof = await jeton('prof.maths@le-phare.ci');
    expect((await app.inject({ method: 'POST', url: '/api/referentiel/cycles', headers: auth(prof), payload: { code: 'ZZ', libelle: 'Interdit' } })).statusCode).toBe(403);
    const parent = await jeton('parent1@le-phare.ci');
    expect((await app.inject({ method: 'GET', url: '/api/referentiel', headers: auth(parent) })).statusCode).toBe(403);
  });

  it('période : date du conseil enregistrée et exposée dans le bulletin', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const liste = await app.inject({ method: 'GET', url: '/api/periodes', headers: auth(directeur) });
    expect(liste.statusCode).toBe(200);
    const periodes = (liste.json() as { data: Array<{ id: string; dateConseil: string | null }> }).data;
    expect(periodes.length).toBeGreaterThan(0);
    const periode = periodes.find((p) => p.dateConseil === null) ?? periodes[0]!;
    const originale = periode.dateConseil;

    const patch = await app.inject({ method: 'PATCH', url: `/api/periodes/${periode.id}`, headers: auth(directeur), payload: { dateConseil: '2026-01-15' } });
    expect(patch.statusCode).toBe(200);
    expect((patch.json() as { dateConseil: string }).dateConseil).toBe('2026-01-15');
    expect((await app.inject({ method: 'PATCH', url: `/api/periodes/${periode.id}`, headers: auth(directeur), payload: { dateConseil: '15-01-2026' } })).statusCode).toBe(400);

    const classe = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaire: { active: true } },
      select: { id: true },
    });
    const bulletin = await app.inject({ method: 'GET', url: `/api/bulletins/classe/${classe.id}?periodeId=${periode.id}`, headers: auth(directeur) });
    expect(bulletin.statusCode).toBe(200);
    expect((bulletin.json() as { periode: { dateConseil: string | null } }).periode.dateConseil).toBe('2026-01-15');

    const pdf = await app.inject({ method: 'GET', url: `/api/bulletins/classe/${classe.id}/pdf?periodeId=${periode.id}`, headers: auth(directeur) });
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');

    const retour = await app.inject({ method: 'PATCH', url: `/api/periodes/${periode.id}`, headers: auth(directeur), payload: { dateConseil: originale } });
    expect(retour.statusCode).toBe(200);
  });
});

describe('Phase 6.5 : listes de moyennes et courbe de performance', () => {
  async function contexteBulletin(directeur: string) {
    const classe = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaire: { active: true } },
      select: { id: true },
    });
    const periodes = (await app.inject({ method: 'GET', url: '/api/periodes', headers: auth(directeur) })).json() as {
      data: Array<{ id: string; nom: string }>;
    };
    const periode = periodes.data[0]!;
    const bulletin = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${classe.id}?periodeId=${periode.id}`,
      headers: auth(directeur),
    });
    expect(bulletin.statusCode).toBe(200);
    const donnees = bulletin.json() as {
      periode: { id: string };
      eleves: Array<{ id: string; moyenneGenerale: number | null; rang: number | null }>;
      statistiques: { moyenneClasse: number | null };
    };
    return { classeId: classe.id, periode, donnees };
  }

  it('courbe de performance : moyenne de l’élève par période face à la classe', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const { donnees } = await contexteBulletin(directeur);
    const eleve = donnees.eleves.find((e) => e.moyenneGenerale !== null);
    expect(eleve).toBeDefined();

    const res = await app.inject({ method: 'GET', url: `/api/bulletins/${eleve!.id}/performance`, headers: auth(directeur) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      eleve: { id: string; classe: string; nom: string; prenom: string };
      annee: { libelle: string };
      points: Array<{
        periodeId: string;
        nom: string;
        ordre: number;
        moyenneEleve: number | null;
        moyenneClasse: number | null;
        rang: number | null;
        effectif: number;
      }>;
    };
    expect(body.eleve).toMatchObject({ id: eleve!.id, classe: '6e A' });
    expect(body.annee.libelle).toBe('2025-2026');
    expect(body.points.length).toBeGreaterThanOrEqual(1);
    for (const point of body.points) {
      expect(point.nom).toBeTruthy();
      expect(point.effectif).toBeGreaterThan(0);
      expect(point.moyenneEleve === null || (point.moyenneEleve >= 0 && point.moyenneEleve <= 20)).toBe(true);
      expect(point.moyenneClasse === null || (point.moyenneClasse >= 0 && point.moyenneClasse <= 20)).toBe(true);
    }
    const point = body.points.find((p) => p.periodeId === donnees.periode.id)!;
    expect(point.moyenneEleve).toBe(eleve!.moyenneGenerale);
    expect(point.moyenneClasse).toBe(donnees.statistiques.moyenneClasse);
    expect(point.rang).toBe(eleve!.rang);

    // Accès : parent d'un autre élève refusé, anonyme refusé, élève inconnu → 404
    const autre = donnees.eleves.find((e) => e.id !== eleve!.id)!;
    const parent = await jeton('parent1@le-phare.ci');
    expect((await app.inject({ method: 'GET', url: `/api/bulletins/${autre.id}/performance`, headers: auth(parent) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `/api/bulletins/${eleve!.id}/performance` })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/bulletins/inconnu/performance', headers: auth(directeur) })).statusCode).toBe(404);
  });

  it('listes des moyennes PDF : par classe et par matière', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const { classeId, periode } = await contexteBulletin(directeur);

    const liste = await app.inject({ method: 'GET', url: `/api/bulletins/classe/${classeId}/liste-moyennes/pdf`, headers: auth(directeur) });
    expect(liste.statusCode).toBe(200);
    expect(liste.headers['content-type']).toContain('application/pdf');
    expect(liste.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    expect(liste.rawPayload.length).toBeGreaterThan(2000);
    expect(String(liste.headers['content-disposition'])).toContain('liste-moyennes-6e-a.pdf');

    const parMatiere = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${classeId}/moyennes-matieres/pdf?periodeId=${periode.id}`,
      headers: auth(directeur),
    });
    expect(parMatiere.statusCode).toBe(200);
    expect(parMatiere.headers['content-type']).toContain('application/pdf');
    expect(parMatiere.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    expect(String(parMatiere.headers['content-disposition'])).toContain('moyennes-matieres-6e-a');

    // Période manquante → 400 ; classe inconnue → 404 ; rôles non pédagogiques → 403
    expect((await app.inject({ method: 'GET', url: `/api/bulletins/classe/${classeId}/moyennes-matieres/pdf`, headers: auth(directeur) })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/bulletins/classe/inconnue/liste-moyennes/pdf', headers: auth(directeur) })).statusCode).toBe(404);
    const parent = await jeton('parent1@le-phare.ci');
    expect((await app.inject({ method: 'GET', url: `/api/bulletins/classe/${classeId}/liste-moyennes/pdf`, headers: auth(parent) })).statusCode).toBe(403);
    const eleve = await jeton('eleve1@le-phare.ci');
    expect((await app.inject({ method: 'GET', url: `/api/bulletins/classe/${classeId}/liste-moyennes/pdf`, headers: auth(eleve) })).statusCode).toBe(403);
  });
});

describe('Phase 6.5 : images officielles et performance', () => {
  // PNG 1×1 transparent
  const PNG_1X1 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

  it('logo, signature et cachet : enregistrés, exposés et intégrés au bulletin PDF', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const avant = (await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(directeur) })).json() as {
      ecole: { logoPath: string | null; signaturePath: string | null; cachetPath: string | null };
    };
    const champs = { logo: 'logoPath', signature: 'signaturePath', cachet: 'cachetPath' } as const;

    try {
      for (const type of ['logo', 'signature', 'cachet'] as const) {
        const res = await app.inject({ method: 'PUT', url: '/api/etablissement/assets', headers: auth(directeur), payload: { type, dataUrl: PNG_1X1 } });
        expect(res.statusCode, type).toBe(200);
        expect((res.json() as { ecole: Record<string, unknown> }).ecole[champs[type]]).toBe(PNG_1X1);
      }

      const relu = (await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(directeur) })).json() as {
        ecole: { logoPath: string | null; signaturePath: string | null; cachetPath: string | null };
      };
      expect(relu.ecole).toMatchObject({ logoPath: PNG_1X1, signaturePath: PNG_1X1, cachetPath: PNG_1X1 });

      // Le bulletin PDF se génère toujours avec logo, signature et cachet
      const classe = await prisma.classe.findFirstOrThrow({
        where: { nom: '6e A', anneeScolaire: { active: true } },
        select: { id: true },
      });
      const periodes = (await app.inject({ method: 'GET', url: '/api/periodes', headers: auth(directeur) })).json() as {
        data: Array<{ id: string }>;
      };
      const pdf = await app.inject({
        method: 'GET',
        url: `/api/bulletins/classe/${classe.id}/pdf?periodeId=${periodes.data[0]!.id}`,
        headers: auth(directeur),
      });
      expect(pdf.statusCode).toBe(200);
      expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');

      // Validation : format refusé, type inconnu, rôle non autorisé
      expect((await app.inject({ method: 'PUT', url: '/api/etablissement/assets', headers: auth(directeur), payload: { type: 'logo', dataUrl: 'https://exemple.ci/logo.png' } })).statusCode).toBe(400);
      expect((await app.inject({ method: 'PUT', url: '/api/etablissement/assets', headers: auth(directeur), payload: { type: 'photo', dataUrl: PNG_1X1 } })).statusCode).toBe(400);
      const parent = await jeton('parent1@le-phare.ci');
      expect((await app.inject({ method: 'PUT', url: '/api/etablissement/assets', headers: auth(parent), payload: { type: 'logo', dataUrl: PNG_1X1 } })).statusCode).toBe(403);
    } finally {
      for (const type of ['logo', 'signature', 'cachet'] as const) {
        await app.inject({
          method: 'PUT',
          url: '/api/etablissement/assets',
          headers: auth(directeur),
          payload: { type, dataUrl: avant.ecole[champs[type]] },
        });
      }
    }
    const apres = (await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(directeur) })).json() as {
      ecole: { logoPath: string | null; signaturePath: string | null; cachetPath: string | null };
    };
    expect(apres.ecole).toEqual(avant.ecole);
  });

  it('compression HTTP : les réponses volumineuses sont compressées en gzip', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const classe = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaire: { active: true } },
      select: { id: true },
    });
    const periodes = (await app.inject({ method: 'GET', url: '/api/periodes', headers: auth(directeur) })).json() as {
      data: Array<{ id: string }>;
    };
    const res = await app.inject({
      method: 'GET',
      url: `/api/bulletins/classe/${classe.id}?periodeId=${periodes.data[0]!.id}`,
      headers: { ...auth(directeur), 'accept-encoding': 'gzip, deflate' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
  });
});

describe('Phase 6.5 : paramètres de l’établissement', () => {
  interface ParametresTest {
    mentions: { tb: number; b: number; ab: number; passable: number };
    decisions: { admis: number; passageConditionnel: number; redouble: number };
    joursClasse: number[];
    feries: string[];
    prefixes: { matricule: string; recu: string };
    notation: { poidsDevoirs: number; poidsCompositions: number };
    affectations: Array<{ niveauId: string; matiereId: string; enseignantId: string }>;
  }

  async function lireParametres(directeur: string): Promise<ParametresTest> {
    const res = await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(directeur) });
    expect(res.statusCode).toBe(200);
    return (res.json() as { ecole: { parametres: ParametresTest } }).ecole.parametres;
  }

  it('lecture, réglage, validation et droits des paramètres de l’établissement', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const avant = await lireParametres(directeur);

    // Valeurs par défaut exposées par l'API (école sans paramètres enregistrés)
    expect(avant.mentions).toEqual({ tb: 16, b: 14, ab: 12, passable: 10 });
    expect(avant.decisions).toEqual({ admis: 10, passageConditionnel: 8, redouble: 7 });
    expect(avant.joursClasse).toEqual([1, 2, 3, 4, 5, 6]);
    expect(avant.prefixes).toEqual({ matricule: 'MAT', recu: 'REC' });
    expect(avant.notation).toEqual({ poidsDevoirs: 1, poidsCompositions: 2 });

    const personnalises = {
      mentions: { tb: 18, b: 15, ab: 12, passable: 11 },
      decisions: { admis: 12, passageConditionnel: 9, redouble: 6 },
      joursClasse: [5, 1, 2, 3, 4],
      feries: ['2026-12-25', '2026-05-01'],
      prefixes: { matricule: 'elv', recu: 'quit' },
      notation: { poidsDevoirs: 2, poidsCompositions: 1 },
    };

    // Validation (avant toute écriture)
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { ...personnalises, mentions: { tb: 12, b: 14, ab: 12, passable: 10 } } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { ...personnalises, decisions: { admis: 8, passageConditionnel: 10, redouble: 7 } } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { ...personnalises, joursClasse: [] } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { ...personnalises, feries: ['25/12/2026'] } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { ...personnalises, prefixes: { matricule: 'X-1', recu: 'REC' } } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { ...personnalises, notation: { poidsDevoirs: 0, poidsCompositions: 1 } } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { mentions: personnalises.mentions } })).statusCode).toBe(400);

    // Droits
    for (const email of ['parent1@le-phare.ci', 'prof.maths@le-phare.ci', 'comptable@le-phare.ci', 'secretaire@le-phare.ci']) {
      const token = await jeton(email);
      const refus = await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(token), payload: personnalises });
      expect(refus.statusCode, email).toBe(403);
    }
    expect((await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', payload: personnalises })).statusCode).toBe(401);

    // Écriture + relecture (normalisée : préfixes en majuscules, jours et fériés triés)
    try {
      const put = await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: personnalises });
      expect(put.statusCode).toBe(200);
      const attendu: ParametresTest = {
        ...personnalises,
        joursClasse: [1, 2, 3, 4, 5],
        feries: ['2026-05-01', '2026-12-25'],
        prefixes: { matricule: 'ELV', recu: 'QUIT' },
        affectations: [],
      };
      expect((put.json() as { ecole: { parametres: ParametresTest } }).ecole.parametres).toEqual(attendu);
      expect(await lireParametres(directeur)).toEqual(attendu);

      const journal = await prisma.journalAudit.findFirst({
        where: { action: 'ecole.parametres.modifier' },
        orderBy: { createdAt: 'desc' },
        select: { entite: true, entiteId: true },
      });
      expect(journal).toMatchObject({ entite: 'Ecole' });
    } finally {
      const retour = await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: avant });
      expect(retour.statusCode).toBe(200);
    }
    expect(await lireParametres(directeur)).toEqual(avant);
  });

  it('les paramètres pilotent le matricule, la mention, les décisions de clôture et la formule de moyenne', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const base = await lireParametres(directeur);
    const classe = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaire: { active: true } },
      select: { id: true },
    });
    const anneeActive = await prisma.anneeScolaire.findFirstOrThrow({ where: { active: true }, select: { id: true } });
    const periodes = ((await app.inject({ method: 'GET', url: '/api/periodes', headers: auth(directeur) })).json() as {
      data: Array<{ id: string }>;
    }).data;
    expect(periodes.length).toBeGreaterThan(0);

    let eleveCree: string | null = null;
    try {
      const personnalises: ParametresTest = {
        ...base,
        mentions: { tb: 9, b: 8, ab: 7, passable: 6 },
        decisions: { admis: 19, passageConditionnel: 18, redouble: 17 },
        prefixes: { matricule: 'ELV', recu: base.prefixes.recu },
        notation: { poidsDevoirs: 1, poidsCompositions: 1 },
      };
      const put = await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: personnalises });
      expect(put.statusCode).toBe(200);

      // 1) Matricule préfixé par l'établissement
      const creation = await app.inject({
        method: 'POST',
        url: '/api/eleves',
        headers: auth(directeur),
        payload: {
          nom: 'Testparam',
          prenom: 'Awa',
          sexe: 'F',
          dateNaissance: '2013-06-15',
          tuteur: { nom: 'Testparam', prenom: 'Koffi', lien: 'Père', telephone: '+225 07 00 00 00 01' },
          inscription: { classeId: classe.id, anneeScolaireId: anneeActive.id },
        },
      });
      expect(creation.statusCode).toBe(201);
      const cree = creation.json() as { id: string; matricule: string };
      eleveCree = cree.id;
      expect(cree.matricule).toMatch(/^ELV-25-\d{4}$/);

      // 2) Bulletin : mentions selon le barème personnalisé, moyennes recalculées avec les poids 1 / 1
      const bulletin = await app.inject({
        method: 'GET',
        url: `/api/bulletins/classe/${classe.id}?periodeId=${periodes[0]!.id}`,
        headers: auth(directeur),
      });
      expect(bulletin.statusCode).toBe(200);
      const donnees = bulletin.json() as {
        eleves: Array<{
          moyenneGenerale: number | null;
          mention: string | null;
          matieres: Array<{ moyenneDevoirs: number | null; moyenneCompositions: number | null; moyenne: number | null }>;
        }>;
      };
      const evalues = donnees.eleves.filter((e) => e.moyenneGenerale !== null);
      expect(evalues.length).toBeGreaterThan(0);
      for (const eleve of evalues) {
        const moyenne = eleve.moyenneGenerale!;
        const attendue =
          moyenne >= 9 ? 'Très Bien' : moyenne >= 8 ? 'Bien' : moyenne >= 7 ? 'Assez Bien' : moyenne >= 6 ? 'Passable' : 'Insuffisant';
        expect(eleve.mention).toBe(attendue);
      }
      const deuxBlocs = donnees.eleves
        .flatMap((e) => e.matieres)
        .filter((m) => m.moyenneDevoirs !== null && m.moyenneCompositions !== null && m.moyenne !== null);
      expect(deuxBlocs.length).toBeGreaterThan(0);
      for (const matiere of deuxBlocs) {
        const attendue = Math.round(((matiere.moyenneDevoirs! + matiere.moyenneCompositions!) / 2 + Number.EPSILON) * 100) / 100;
        expect(matiere.moyenne).toBe(attendue);
      }

      // 3) Aperçu de clôture : décisions proposées selon les seuils personnalisés (19 / 18 / 17)
      const apercu = await app.inject({ method: 'GET', url: '/api/pilotage/cloture/apercu', headers: auth(directeur) });
      expect(apercu.statusCode).toBe(200);
      const lignes = (apercu.json() as {
        eleves: Array<{ moyenneAnnuelle: number | null; decisionProposee: string | null }>;
      }).eleves;
      expect(lignes.length).toBeGreaterThan(0);
      for (const ligne of lignes) {
        if (ligne.moyenneAnnuelle === null) {
          expect(ligne.decisionProposee).toBeNull();
          continue;
        }
        const m = ligne.moyenneAnnuelle;
        const attendue = m >= 19 ? 'admis' : m >= 18 ? 'passage_conditionnel' : m >= 17 ? 'redouble' : 'exclusion';
        expect(ligne.decisionProposee, `moyenne ${m}`).toBe(attendue);
      }
    } finally {
      await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: base });
      if (eleveCree) await supprimerEleveTest(eleveCree);
    }
  });

  it('affectations par défaut : matrice niveau × matière validée et exposée', async () => {
    const directeur = await jeton('directeur@le-phare.ci');
    const base = await lireParametres(directeur);
    const ecole = await prisma.ecole.findFirstOrThrow({ select: { id: true } });
    const classe = await prisma.classe.findFirstOrThrow({
      where: { nom: '6e A', anneeScolaire: { active: true } },
      select: { niveauId: true },
    });
    const matiere = await prisma.matiere.findFirstOrThrow({
      where: { ecoleId: ecole.id },
      orderBy: { nom: 'asc' },
      select: { id: true },
    });
    const enseignant = await prisma.utilisateur.findFirstOrThrow({
      where: { ecoleId: ecole.id, role: 'enseignant', actif: true },
      select: { id: true },
    });
    const parent = await prisma.utilisateur.findFirstOrThrow({
      where: { ecoleId: ecole.id, role: 'parent' },
      select: { id: true },
    });
    const affectation = { niveauId: classe.niveauId, matiereId: matiere.id, enseignantId: enseignant.id };
    const affectations = [affectation];

    try {
      // Validation avant écriture : identifiants de l'école, enseignant réel, pas de doublon
      const putInvalide = (payload: unknown) =>
        app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: payload as Record<string, unknown> });
      expect((await putInvalide({ ...base, affectations: [{ ...affectation, niveauId: 'inconnu' }] })).statusCode).toBe(400);
      expect((await putInvalide({ ...base, affectations: [{ ...affectation, matiereId: 'inconnu' }] })).statusCode).toBe(400);
      expect((await putInvalide({ ...base, affectations: [{ ...affectation, enseignantId: parent.id }] })).statusCode).toBe(400);
      expect((await putInvalide({ ...base, affectations: [affectation, affectation] })).statusCode).toBe(400);
      // Rôle non autorisé
      const comptable = await jeton('comptable@le-phare.ci');
      const refus = await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(comptable), payload: { ...base, affectations: [affectation] } });
      expect(refus.statusCode).toBe(403);

      // Enregistrement + relecture
      const put = await app.inject({ method: 'PUT', url: '/api/etablissement/parametres', headers: auth(directeur), payload: { ...base, affectations } });
      expect(put.statusCode).toBe(200);
      const relu = await lireParametres(directeur);
      expect(relu.affectations).toEqual(affectations);
      expect(relu.mentions).toEqual(base.mentions);
      expect(relu.prefixes).toEqual(base.prefixes);
      expect(relu.notation).toEqual(base.notation);
    } finally {
      const retour = await app.inject({
        method: 'PUT',
        url: '/api/etablissement/parametres',
        headers: auth(directeur),
        payload: { ...base, affectations: base.affectations },
      });
      expect(retour.statusCode).toBe(200);
    }
    expect((await lireParametres(directeur)).affectations).toEqual(base.affectations);
  });
});

describe('Phase 6.5 : multi-établissements (super administrateur)', () => {
  const emailSuperadmin = 'superadmin@le-phare.ci';

  beforeAll(async () => {
    const { hashPassword } = await import('./lib/crypto.js');
    const ecole = await prisma.ecole.findFirstOrThrow({ where: { slug: 'le-phare' }, select: { id: true } });
    await prisma.utilisateur.upsert({
      where: { ecoleId_email: { ecoleId: ecole.id, email: emailSuperadmin } },
      update: { role: 'superadmin', actif: true },
      create: {
        ecoleId: ecole.id,
        email: emailSuperadmin,
        nom: 'Scolango',
        prenom: 'Super Admin',
        role: 'superadmin',
        passwordHash: await hashPassword(env.DEMO_PASSWORD),
      },
    });
  });

  it('liste les écoles et crée un établissement avec son année active et son administrateur', async () => {
    const superadmin = await jeton(emailSuperadmin);

    const liste = await app.inject({ method: 'GET', url: '/api/ecoles', headers: auth(superadmin) });
    expect(liste.statusCode).toBe(200);
    const ecoles = (
      liste.json() as {
        data: Array<{
          slug: string;
          nbEleves: number;
          nbUtilisateurs: number;
          nbAnnees: number;
          anneeActive: { libelle: string } | null;
        }>;
      }
    ).data;
    const phare = ecoles.find((e) => e.slug === 'le-phare');
    expect(phare).toMatchObject({ nbEleves: 32, nbAnnees: 1 });
    expect(phare!.nbUtilisateurs).toBeGreaterThanOrEqual(18);
    expect(phare!.anneeActive?.libelle).toBe('2025-2026');

    // Rôles non autorisés (admin, directeur, parent) et anonyme
    for (const email of ['admin@le-phare.ci', 'directeur@le-phare.ci', 'parent1@le-phare.ci']) {
      const token = await jeton(email);
      expect((await app.inject({ method: 'GET', url: '/api/ecoles', headers: auth(token) })).statusCode, email).toBe(403);
    }
    expect((await app.inject({ method: 'GET', url: '/api/ecoles' })).statusCode).toBe(401);

    const slug = `college-test-${Date.now()}`;
    const payload = {
      nom: 'Collège Test de Yamoussoukro',
      slug,
      ville: 'Yamoussoukro',
      pays: "Côte d'Ivoire",
      devise: 'xof',
      telephone: '+225 27 00 00 00 02',
      email: 'contact@college-test.ci',
      annee: { libelle: '2026-2027', dateDebut: '2026-09-15', dateFin: '2027-06-30' },
      admin: { nom: 'Koné', prenom: 'Awa', email: 'awa.kone@college-test.ci' },
    };

    // Validation avant écriture
    expect((await app.inject({ method: 'POST', url: '/api/ecoles', headers: auth(superadmin), payload: { ...payload, nom: 'A' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/ecoles', headers: auth(superadmin), payload: { ...payload, slug: 'Slug Invalide !' } })).statusCode).toBe(400);
    expect(
      (await app.inject({ method: 'POST', url: '/api/ecoles', headers: auth(superadmin), payload: { ...payload, annee: { libelle: '2026-2027', dateDebut: '2027-06-30', dateFin: '2026-09-15' } } })).statusCode,
    ).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/ecoles', headers: auth(superadmin), payload: { ...payload, slug: 'le-phare' } })).statusCode).toBe(409);
    const admin = await jeton('admin@le-phare.ci');
    expect((await app.inject({ method: 'POST', url: '/api/ecoles', headers: auth(admin), payload })).statusCode).toBe(403);

    const cree = { ecoleId: '', userId: '' };
    try {
      const creation = await app.inject({ method: 'POST', url: '/api/ecoles', headers: auth(superadmin), payload });
      expect(creation.statusCode).toBe(201);
      const corps = creation.json() as {
        ecole: { id: string; nom: string; slug: string; devise: string };
        annee: { id: string; libelle: string };
        admin: { id: string; email: string; motDePasseGenere: string };
      };
      cree.ecoleId = corps.ecole.id;
      cree.userId = corps.admin.id;
      expect(corps.ecole).toMatchObject({ nom: payload.nom, slug, devise: 'XOF' });
      expect(corps.annee.libelle).toBe('2026-2027');
      expect(corps.admin.email).toBe('awa.kone@college-test.ci');
      expect(corps.admin.motDePasseGenere).toHaveLength(12);

      // Le nouvel administrateur se connecte avec le code établissement + mot de passe généré
      const connexion = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: corps.admin.email, password: corps.admin.motDePasseGenere, ecoleSlug: slug },
      });
      expect(connexion.statusCode).toBe(200);
      const jetonAdmin = (connexion.json() as { accessToken: string }).accessToken;

      const etab = await app.inject({ method: 'GET', url: '/api/etablissement', headers: auth(jetonAdmin) });
      expect(etab.statusCode).toBe(200);
      const donnees = etab.json() as {
        ecole: { nom: string; devise: string; parametres: { mentions: { tb: number } } };
        anneeActive: { libelle: string };
      };
      expect(donnees.ecole).toMatchObject({ nom: payload.nom, devise: 'XOF' });
      expect(donnees.ecole.parametres.mentions.tb).toBe(16);
      expect(donnees.anneeActive.libelle).toBe('2026-2027');

      // L'admin du nouvel établissement gère son école, mais pas la liste des écoles
      expect((await app.inject({ method: 'GET', url: '/api/ecoles', headers: auth(jetonAdmin) })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PUT', url: '/api/etablissement', headers: auth(jetonAdmin), payload: { ville: 'Bouaké' } })).statusCode).toBe(200);

      // Journal et liste à jour
      const trace = await prisma.journalAudit.findFirst({
        where: { action: 'ecole.creer', entiteId: corps.ecole.id },
        select: { entite: true },
      });
      expect(trace).toMatchObject({ entite: 'Ecole' });
      const relue = (await app.inject({ method: 'GET', url: '/api/ecoles', headers: auth(superadmin) })).json() as {
        data: Array<{ slug: string; nbEleves: number; anneeActive: { libelle: string } | null }>;
      };
      expect(relue.data.find((e) => e.slug === slug)).toMatchObject({ nbEleves: 0, anneeActive: { libelle: '2026-2027' } });
    } finally {
      if (cree.ecoleId) {
        await prisma.journalAudit.deleteMany({ where: { ecoleId: cree.ecoleId } });
        await prisma.refreshToken.deleteMany({ where: { utilisateurId: cree.userId } });
        await prisma.utilisateur.deleteMany({ where: { ecoleId: cree.ecoleId } });
        await prisma.anneeScolaire.deleteMany({ where: { ecoleId: cree.ecoleId } });
        await prisma.ecole.delete({ where: { id: cree.ecoleId } });
      }
    }
  });
});
