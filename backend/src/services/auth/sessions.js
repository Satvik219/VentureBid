// Login par PostgreSQL session aur hashed refresh token store karta hai.
// Refresh request session row lock karti hai, taaki concurrent requests token
// do baar consume na karein. Replayed token poori session revoke karta hai.
import { timingSafeEqual } from 'node:crypto';
import { SESSION_SECONDS } from '../../constants/security.js';
import { AppError } from '../../utils/app-error.js';
import { publicUser } from '../profile/public-user.js';
import { hashToken } from './tokens.js';

function invalidSession() {
  return new AppError(401, 'INVALID_SESSION', 'Sign in again to continue.');
}

export function createSessionService(database, tokens) {
  async function issue(connection, user, session) {
    const { token, tokenId } = tokens.issueRefresh(user.id, session.id, session.expiresAt);
    await connection.refreshToken.create({
      data: { id: tokenId, sessionId: session.id, tokenHash: hashToken(token) },
    });
    return {
      user,
      accessToken: tokens.issueAccess(user.id, session.id),
      refreshToken: token,
      expiresAt: session.expiresAt,
    };
  }

  async function open(connection, user) {
    const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000);
    const session = await connection.authSession.create({ data: { userId: user.id, expiresAt } });
    return issue(connection, user, session);
  }

  async function rotate(refreshToken) {
    const claims = tokens.verifyRefresh(refreshToken);
    if (!claims) throw invalidSession();

    const result = await database.$transaction(async (transaction) => {
      const rows = await transaction.$queryRaw`
        SELECT id FROM auth_sessions WHERE id = ${claims.sid}::uuid FOR UPDATE
      `;
      if (!rows.length) return null;

      const session = await transaction.authSession.findUnique({
        where: { id: claims.sid },
        include: { user: { select: publicUser } },
      });
      const now = new Date();
      if (session.userId !== claims.sub || session.revokedAt || session.expiresAt <= now)
        return null;
      const previous = await transaction.refreshToken.findUnique({ where: { id: claims.jti } });
      if (
        previous?.sessionId !== session.id ||
        !timingSafeEqual(
          Buffer.from(previous.tokenHash, 'hex'),
          Buffer.from(hashToken(refreshToken), 'hex'),
        )
      ) {
        return null;
      }

      // Error transaction ke bahar throw karte hain taaki replay par revocation rollback na ho.
      if (previous.consumedAt) {
        await transaction.authSession.update({
          where: { id: session.id },
          data: { revokedAt: now },
        });
        return null;
      }

      await transaction.refreshToken.update({
        where: { id: previous.id },
        data: { consumedAt: now },
      });
      return issue(transaction, session.user, session);
    });

    if (!result) throw invalidSession();
    return result;
  }

  async function authenticate(accessToken) {
    const claims = tokens.verifyAccess(accessToken);
    if (!claims) throw invalidSession();
    const session = await database.authSession.findFirst({
      where: {
        id: claims.sid,
        userId: claims.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { userId: true },
    });
    if (!session) throw invalidSession();
    return session.userId;
  }

  async function revoke(refreshToken, accessToken) {
    const claims = [tokens.verifyRefresh(refreshToken), tokens.verifyAccess(accessToken)].filter(
      Boolean,
    );
    if (!claims.length) return;
    await database.authSession.updateMany({
      where: { OR: claims.map(({ sid, sub }) => ({ id: sid, userId: sub })), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  return { open, rotate, authenticate, revoke };
}
