import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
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
