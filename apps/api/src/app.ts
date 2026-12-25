import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import type { PrismaClient } from '@scolango/db';
import type { Env } from './env.js';
import { AppError } from './lib/errors.js';
import { detailsValidation } from './lib/validation.js';
import { registerAuthDecorators } from './plugins/auth.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { anneesRoutes, etablissementRoutes } from './routes/etablissement.js';
import { classesRoutes } from './routes/classes.js';
import { matieresRoutes } from './routes/matieres.js';
import { notesRoutes } from './routes/notes.js';
import { periodesRoutes } from './routes/periodes.js';
import { bulletinsRoutes } from './routes/bulletins.js';
import { presencesRoutes } from './routes/presences.js';
import { disciplineRoutes } from './routes/discipline.js';
import { emploiDuTempsRoutes } from './routes/emploi-du-temps.js';
import { financeRoutes } from './routes/finance.js';
import { etatsFinanceRoutes } from './routes/etats-finance.js';
import { pilotageRoutes } from './routes/pilotage.js';
import { referentielRoutes } from './routes/referentiel.js';
import { elevesRoutes } from './routes/eleves.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { journalRoutes } from './routes/journal.js';
import { utilisateursRoutes } from './routes/utilisateurs.js';
import { ecolesRoutes } from './routes/ecoles.js';

export interface BuildAppOptions {
  env: Env;
  prisma: PrismaClient;
  logger?: boolean | Record<string, unknown>;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { env, prisma } = options;

  const app = Fastify({
    logger:
      options.logger ??
      (env.NODE_ENV === 'test' ? false : { level: env.NODE_ENV === 'development' ? 'info' : 'warn' }),
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  });

  app.decorate('prisma', prisma);
  app.decorate('config', env);
  registerAuthDecorators(app, env);

  await app.register(helmet, {
    contentSecurityPolicy:
      env.NODE_ENV === 'production'
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:'],
              fontSrc: ["'self'", 'data:'],
              connectSrc: ["'self'"],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
    crossOriginEmbedderPolicy: false,
  });

  await app.register(cors, {
    origin: env.WEB_ORIGIN.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    credentials: true,
  });

  await app.register(cookie);
  // Compression HTTP (gzip / deflate) — P6.5, lot 5 (L5.2) : JSON, PDF et assets au-delà de 1 Ko.
  await app.register(compress, { global: true, threshold: 1024 });

  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      error: { code: 'TROP_DE_REQUETES', message: 'Trop de requêtes. Réessayez dans un instant.' },
    }),
  });

  app.setErrorHandler((error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: { code: 'VALIDATION', message: 'Données invalides.', details: detailsValidation(error) },
      });
    }

    const code = (error as { code?: string }).code;

    if (code === 'P2002') {
      return reply
        .code(409)
        .send({ error: { code: 'CONFLIT', message: 'Cette valeur existe déjà (contrainte d’unicité).' } });
    }
    if (code === 'P2025') {
      return reply.code(404).send({ error: { code: 'INTROUVABLE', message: 'Ressource introuvable.' } });
    }
    if (code === 'P2003') {
      return reply.code(409).send({
        error: { code: 'CONFLIT', message: 'Opération impossible : des données liées existent.' },
      });
    }
    if (code === 'FST_ERR_CTP_INVALID_JSON_BODY') {
      return reply
        .code(400)
        .send({ error: { code: 'JSON_INVALIDE', message: 'Corps JSON invalide.' } });
    }

    if (typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({
        error: { code: code ?? 'REQUETE_INVALIDE', message: error.message || 'Requête invalide.' },
      });
    }

    request.log.error({ err: error }, 'Erreur non gérée');
    return reply
      .code(500)
      .send({ error: { code: 'ERREUR_INTERNE', message: 'Erreur interne du serveur.' } });
  });

  await app.register(healthRoutes, { prefix: '/api' });
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(etablissementRoutes, { prefix: '/api/etablissement' });
  await app.register(anneesRoutes, { prefix: '/api/annees' });
  await app.register(classesRoutes, { prefix: '/api/classes' });
  await app.register(matieresRoutes, { prefix: '/api/matieres' });
  await app.register(periodesRoutes, { prefix: '/api/periodes' });
  await app.register(notesRoutes, { prefix: '/api/notes' });
  await app.register(bulletinsRoutes, { prefix: '/api/bulletins' });
  await app.register(presencesRoutes, { prefix: '/api/presences' });
  await app.register(disciplineRoutes, { prefix: '/api/discipline' });
  await app.register(emploiDuTempsRoutes, { prefix: '/api/emploi-du-temps' });
  await app.register(financeRoutes, { prefix: '/api/finance' });
  await app.register(etatsFinanceRoutes, { prefix: '/api/finance/etats' });
  await app.register(pilotageRoutes, { prefix: '/api/pilotage' });
  await app.register(referentielRoutes, { prefix: '/api/referentiel' });
  await app.register(elevesRoutes, { prefix: '/api/eleves' });
  await app.register(dashboardRoutes, { prefix: '/api/dashboard' });
  await app.register(journalRoutes, { prefix: '/api/journal' });
  await app.register(utilisateursRoutes, { prefix: '/api/utilisateurs' });
  await app.register(ecolesRoutes, { prefix: '/api/ecoles' });

  // En production, l'API sert le front compilé (apps/web/dist) sur la même origine.
  const ici = path.dirname(fileURLToPath(import.meta.url));
  const webDist = path.resolve(ici, '../../web/dist');
  const frontDisponible = env.NODE_ENV === 'production' && fs.existsSync(path.join(webDist, 'index.html'));

  if (frontDisponible) {
    await app.register(fastifyStatic, { root: webDist, prefix: '/' });
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api') || !frontDisponible) {
      return reply.code(404).send({ error: { code: 'ROUTE_INCONNUE', message: 'Route inconnue.' } });
    }
    return reply.sendFile('index.html');
  });

  return app;
}
