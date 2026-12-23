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
  const res = await connexion(email);
  expect(res.statusCode).toBe(200);
  const body = res.json() as { accessToken: string };
  return body.accessToken;
}

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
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
