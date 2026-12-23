import type { FastifyReply } from 'fastify';
import type { PrismaClient } from '@scolango/db';
import type { Permission, Role } from '@scolango/domain';
import type { Env } from './env.js';

export interface AuthUser {
  id: string;
  ecoleId: string;
  role: Role;
  email: string;
  nom: string;
  prenom: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser: AuthUser | null;
  }
  interface FastifyInstance {
    prisma: PrismaClient;
    config: Env;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requirePermission: (
      permission: Permission,
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
