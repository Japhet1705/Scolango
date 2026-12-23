import type { FastifyInstance, FastifyRequest } from 'fastify';
import { loginSchema } from '@scolango/domain';
import { AppError, conflict, notFound, unauthorized } from '../lib/errors.js';
import { parseOrThrow } from '../lib/validation.js';
import { generateRefreshToken, hashPassword, sha256, verifyPassword } from '../lib/crypto.js';
import { signAccessToken } from '../lib/jwt.js';
import { journaliser } from '../lib/audit.js';

const COOKIE_SESSION = 'scolango_rt';
const CHEMIN_COOKIE = '/api/auth';
const MAX_TENTATIVES = 5;
const DUREE_VERROU_MS = 15 * 60 * 1000;

const ECOLE_SELECT = { id: true, nom: true, slug: true, devise: true } as const;

const COMPTES_DEMO = [
  { email: 'admin@le-phare.ci', role: 'admin', nom: 'Serge Ouattara' },
  { email: 'directeur@le-phare.ci', role: 'directeur', nom: 'Aminata Bamba' },
  { email: 'secretaire@le-phare.ci', role: 'secretaire', nom: 'Estelle Konan' },
  { email: 'comptable@le-phare.ci', role: 'comptable', nom: 'Patrick Yao' },
  { email: 'prof.maths@le-phare.ci', role: 'enseignant', nom: 'Jean-Baptiste Kouassi' },
  { email: 'parent1@le-phare.ci', role: 'parent', nom: 'Brigitte Kouadio' },
  { email: 'eleve1@le-phare.ci', role: 'eleve', nom: 'Aya Kouadio' },
];

interface UtilisateurAvecEcole {
  id: string;
  email: string;
  nom: string;
  prenom: string;
  role: string;
  telephone: string | null;
  photoPath: string | null;
  specialite: string | null;
  ecoleId: string;
  ecole?: { id: string; nom: string; slug: string; devise: string } | null;
}

function versUtilisateurPublic(u: UtilisateurAvecEcole) {
  return {
    id: u.id,
    email: u.email,
    nom: u.nom,
    prenom: u.prenom,
    role: u.role,
    telephone: u.telephone,
    photoPath: u.photoPath,
    specialite: u.specialite,
    ecoleId: u.ecoleId,
    ecole: u.ecole ?? null,
  };
}

// Hash factice : vérifié quand l'e-mail est inconnu pour égaliser le temps de réponse.
let hashFactice: string | null = null;
async function obtenirHashFactice(): Promise<string> {
  if (!hashFactice) hashFactice = await hashPassword('mot-de-passe-factice-scolango');
  return hashFactice;
}

function optionsCookie(maxAgeSecondes: number, secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: CHEMIN_COOKIE,
    maxAge: maxAgeSecondes,
  };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const env = app.config;

  async function emettreRefresh(utilisateurId: string, request: FastifyRequest): Promise<string> {
    const brut = generateRefreshToken();
    const expireLe = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
    await app.prisma.refreshToken.create({
      data: {
        utilisateurId,
        jetonHash: sha256(brut),
        expireLe,
        userAgent: request.headers['user-agent']?.slice(0, 250) ?? null,
        ip: request.ip.slice(0, 60),
      },
    });
    return brut;
  }

  app.post(
    '/login',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { email, password, ecoleSlug } = parseOrThrow(loginSchema, request.body);

      const candidats = await app.prisma.utilisateur.findMany({
        where: { email, ...(ecoleSlug ? { ecole: { slug: ecoleSlug } } : {}) },
        include: { ecole: { select: ECOLE_SELECT } },
        take: 3,
      });

      if (candidats.length > 1) {
        throw conflict(
          'Ce compte existe dans plusieurs établissements. Précisez le code de votre établissement.',
        );
      }

      const utilisateur = candidats[0];
      if (!utilisateur) {
        // Même coût de calcul qu'un compte existant.
        await verifyPassword(await obtenirHashFactice(), password);
        throw unauthorized('IDENTIFIANTS_INCORRECTS', 'E-mail ou mot de passe incorrect.');
      }

      const maintenant = new Date();
      if (utilisateur.verrouilleJusqua && utilisateur.verrouilleJusqua > maintenant) {
        const minutes = Math.max(
          1,
          Math.ceil((utilisateur.verrouilleJusqua.getTime() - maintenant.getTime()) / 60_000),
        );
        throw new AppError(
          429,
          'COMPTE_VERROUILLE',
          `Trop de tentatives. Compte verrouillé encore ${minutes} minute(s).`,
        );
      }

      const motDePasseValide = await verifyPassword(utilisateur.passwordHash, password);
      if (!motDePasseValide) {
        const tentatives = utilisateur.tentativesEchec + 1;
        const verrouiller = tentatives >= MAX_TENTATIVES;
        await app.prisma.utilisateur.update({
          where: { id: utilisateur.id },
          data: {
            tentativesEchec: verrouiller ? 0 : tentatives,
            verrouilleJusqua: verrouiller ? new Date(Date.now() + DUREE_VERROU_MS) : null,
          },
        });
        await journaliser(app, {
          action: 'auth.echec_connexion',
          entite: 'Utilisateur',
          entiteId: utilisateur.id,
          ip: request.ip,
          ecoleId: utilisateur.ecoleId,
        });
        throw unauthorized('IDENTIFIANTS_INCORRECTS', 'E-mail ou mot de passe incorrect.');
      }

      if (!utilisateur.actif) {
        throw unauthorized('COMPTE_DESACTIVE', 'Ce compte est désactivé. Contactez l’administration.');
      }

      // Ménage des anciens jetons révoqués ou expirés depuis plus de 7 jours.
      await app.prisma.refreshToken.deleteMany({
        where: {
          utilisateurId: utilisateur.id,
          OR: [
            { expireLe: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
            { revoqueLe: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
          ],
        },
      });

      const refresh = await emettreRefresh(utilisateur.id, request);
      reply.setCookie(
        COOKIE_SESSION,
        refresh,
        optionsCookie(env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60, env.COOKIE_SECURE),
      );

      const accessToken = await signAccessToken(
        {
          sub: utilisateur.id,
          ecoleId: utilisateur.ecoleId,
          role: utilisateur.role,
          email: utilisateur.email,
          nom: utilisateur.nom,
          prenom: utilisateur.prenom,
        },
        env.JWT_SECRET,
        env.ACCESS_TOKEN_TTL_SECONDS,
      );

      await app.prisma.utilisateur.update({
        where: { id: utilisateur.id },
        data: { tentativesEchec: 0, verrouilleJusqua: null, dernierAccesLe: new Date() },
      });

      await journaliser(app, {
        action: 'auth.connexion',
        entite: 'Utilisateur',
        entiteId: utilisateur.id,
        ip: request.ip,
        utilisateur: {
          id: utilisateur.id,
          nom: utilisateur.nom,
          prenom: utilisateur.prenom,
          role: utilisateur.role,
          ecoleId: utilisateur.ecoleId,
        },
      });

      return reply.send({
        accessToken,
        expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
        user: versUtilisateurPublic(utilisateur),
      });
    },
  );

  app.post('/refresh', async (request, reply) => {
    const brut = request.cookies[COOKIE_SESSION];
    if (!brut) throw unauthorized('SESSION_ABSENTE', 'Aucune session active.');

    const enregistrement = await app.prisma.refreshToken.findUnique({
      where: { jetonHash: sha256(brut) },
      include: {
        utilisateur: { include: { ecole: { select: ECOLE_SELECT } } },
      },
    });

    const maintenant = new Date();
    if (
      !enregistrement ||
      enregistrement.revoqueLe !== null ||
      enregistrement.expireLe <= maintenant
    ) {
      reply.clearCookie(COOKIE_SESSION, { path: CHEMIN_COOKIE });
      throw unauthorized('SESSION_INVALIDE', 'Session expirée. Reconnectez-vous.');
    }

    const utilisateur = enregistrement.utilisateur;
    if (!utilisateur.actif) {
      reply.clearCookie(COOKIE_SESSION, { path: CHEMIN_COOKIE });
      throw unauthorized('COMPTE_DESACTIVE', 'Ce compte est désactivé.');
    }

    const nouveauBrut = generateRefreshToken();
    const rotation = await app.prisma.$transaction(async (tx) => {
      const revoque = await tx.refreshToken.updateMany({
        where: { id: enregistrement.id, revoqueLe: null },
        data: { revoqueLe: maintenant },
      });
      if (revoque.count !== 1) return null;
      const nouveau = await tx.refreshToken.create({
        data: {
          utilisateurId: utilisateur.id,
          jetonHash: sha256(nouveauBrut),
          expireLe: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
          userAgent: request.headers['user-agent']?.slice(0, 250) ?? null,
          ip: request.ip.slice(0, 60),
        },
      });
      await tx.refreshToken.update({
        where: { id: enregistrement.id },
        data: { remplaceParId: nouveau.id },
      });
      return nouveau;
    });

    if (!rotation) {
      reply.clearCookie(COOKIE_SESSION, { path: CHEMIN_COOKIE });
      throw unauthorized('SESSION_INVALIDE', 'Session déjà renouvelée. Reconnectez-vous.');
    }

    reply.setCookie(
      COOKIE_SESSION,
      nouveauBrut,
      optionsCookie(env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60, env.COOKIE_SECURE),
    );

    const accessToken = await signAccessToken(
      {
        sub: utilisateur.id,
        ecoleId: utilisateur.ecoleId,
        role: utilisateur.role,
        email: utilisateur.email,
        nom: utilisateur.nom,
        prenom: utilisateur.prenom,
      },
      env.JWT_SECRET,
      env.ACCESS_TOKEN_TTL_SECONDS,
    );

    return reply.send({
      accessToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: versUtilisateurPublic(utilisateur),
    });
  });

  app.post('/logout', async (request, reply) => {
    const brut = request.cookies[COOKIE_SESSION];
    if (brut) {
      await app.prisma.refreshToken.updateMany({
        where: { jetonHash: sha256(brut), revoqueLe: null },
        data: { revoqueLe: new Date() },
      });
    }
    reply.clearCookie(COOKIE_SESSION, { path: CHEMIN_COOKIE });
    return reply.send({ ok: true });
  });

  app.get('/me', { preHandler: [app.authenticate] }, async (request) => {
    const auth = request.authUser;
    if (!auth) throw unauthorized();
    const utilisateur = await app.prisma.utilisateur.findFirst({
      where: { id: auth.id, ecoleId: auth.ecoleId },
      include: { ecole: { select: ECOLE_SELECT } },
    });
    if (!utilisateur || !utilisateur.actif) {
      throw unauthorized('COMPTE_INACTIF', 'Compte introuvable ou désactivé.');
    }
    return { user: versUtilisateurPublic(utilisateur) };
  });

  app.get('/demo-accounts', async () => {
    if (!env.DEMO_MODE) throw notFound();
    return { password: env.DEMO_PASSWORD, accounts: COMPTES_DEMO };
  });
}
