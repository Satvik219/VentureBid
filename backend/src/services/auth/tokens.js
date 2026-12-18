// JWT sign-in aur refresh ke response me issue hote hain. Alag keys aur
// audiences se refresh JWT access JWT ki jagah use nahi ho sakta. Invalid token reject hota hai.
import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { ACCESS_SECONDS } from '../../constants/security.js';

const issuer = 'venturebid';
const uuid = z.uuid();
const subjects = z.object({ sub: uuid, sid: uuid, jti: uuid });

export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export function createTokenService(env) {
  const configs = {
    access: { secret: env.JWT_ACCESS_SECRET, audience: 'venturebid:api' },
    refresh: { secret: env.JWT_REFRESH_SECRET, audience: 'venturebid:refresh' },
  };

  function sign(kind, userId, sessionId, expiresAtSeconds) {
    const { secret, audience } = configs[kind];
    const tokenId = randomUUID();
    const token = jwt.sign({ sid: sessionId, exp: expiresAtSeconds }, secret, {
      algorithm: 'HS256',
      issuer,
      audience,
      subject: userId,
      jwtid: tokenId,
    });
    return { token, tokenId };
  }

  function verify(kind, token) {
    if (typeof token !== 'string') return null;
    const { secret, audience } = configs[kind];
    try {
      const claims = jwt.verify(token, secret, { algorithms: ['HS256'], issuer, audience });
      const result = subjects.safeParse(claims);
      return result.success ? result.data : null;
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) return null;
      throw error;
    }
  }

  return {
    issueAccess(userId, sessionId) {
      return sign('access', userId, sessionId, Math.floor(Date.now() / 1000) + ACCESS_SECONDS)
        .token;
    },
    issueRefresh(userId, sessionId, expiresAt) {
      return sign('refresh', userId, sessionId, Math.floor(expiresAt.getTime() / 1000));
    },
    verifyAccess: (token) => verify('access', token),
    verifyRefresh: (token) => verify('refresh', token),
  };
}
