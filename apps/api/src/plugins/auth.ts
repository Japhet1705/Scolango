import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { can } from '@scolango/domain';
import type { Env } from '../env.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { forbidden, unauthorized } from '../lib/errors.js';

/**
 * Décorateurs d'authentification et d'autorisation.
 *
 * - `authenticate` lit le jeton d'accès (Bearer), le vérifie et attache
 *   `request.authUser`.
 * - `requirePermission(permission)` vérifie la permission pour le rôle porté
 *   par le jeton, via la même table que le front (`@scolango/domain`).
 */
export function registerAuthDecorators(app: FastifyInstance, env: Env): void {
  app.decorateRequest('authUser', null);

  app.decorate('authenticate', async function (request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) throw unauthorized('TOKEN_MANQUANT', 'Jeton d’accès manquant.');
    const claims = await verifyAccessToken(token, env.JWT_SECRET);
    if (!claims) throw unauthorized('TOKEN_INVALIDE', 'Jeton invalide ou expiré.');
    request.authUser = {
      id: claims.sub,
      ecoleId: claims.ecoleId,
      role: claims.role,
      email: claims.email,
      nom: claims.nom,
      prenom: claims.prenom,
    };
  });

  app.decorate('requirePermission', function (permission) {
    return async function (request: FastifyRequest, reply: FastifyReply): Promise<void> {
      await app.authenticate(request, reply);
      const utilisateur = request.authUser;
      if (!utilisateur) throw unauthorized();
      if (!can(utilisateur.role, permission)) throw forbidden();
    };
  });
}
