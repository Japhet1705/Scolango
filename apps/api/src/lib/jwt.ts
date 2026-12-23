import { SignJWT, jwtVerify } from 'jose';
import type { Role } from '@scolango/domain';

const EMETTEUR = 'scolango';
const AUDIENCE = 'scolango-web';

export interface AccessClaims {
  sub: string;
  ecoleId: string;
  role: Role;
  email: string;
  nom: string;
  prenom: string;
}

function cle(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signAccessToken(
  claims: AccessClaims,
  secret: string,
  ttlSeconds: number,
): Promise<string> {
  return new SignJWT({
    ecoleId: claims.ecoleId,
    role: claims.role,
    email: claims.email,
    nom: claims.nom,
    prenom: claims.prenom,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuer(EMETTEUR)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds)
    .sign(cle(secret));
}

export async function verifyAccessToken(
  token: string,
  secret: string,
): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, cle(secret), {
      issuer: EMETTEUR,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.ecoleId !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      ecoleId: payload.ecoleId,
      role: payload.role as Role,
      email: typeof payload.email === 'string' ? payload.email : '',
      nom: typeof payload.nom === 'string' ? payload.nom : '',
      prenom: typeof payload.prenom === 'string' ? payload.prenom : '',
    };
  } catch {
    return null;
  }
}
