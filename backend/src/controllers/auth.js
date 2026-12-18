// Controllers session service ke result se refresh cookie set aur access
// token JSON me return karte hain. Cookie path session endpoints tak limited hai.
import { API_PREFIX, REFRESH_COOKIE } from '../constants/security.js';
import { getBearer } from '../middleware/authenticate.js';

export function createAuthController(env, accounts, sessions, profiles, passwordResets) {
  const cookie = {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.COOKIE_SAME_SITE,
    path: `${API_PREFIX}/auth`,
  };

  function sendSession(response, session, status = 200) {
    response.cookie(REFRESH_COOKIE, session.refreshToken, {
      ...cookie,
      expires: session.expiresAt,
    });
    return response.status(status).json({ user: session.user, accessToken: session.accessToken });
  }

  return {
    async register(request, response) {
      sendSession(response, await accounts.register(request.body), 201);
    },
    async login(request, response) {
      sendSession(response, await accounts.login(request.body));
    },
    async google(request, response) {
      sendSession(response, await accounts.google(request.body.credential));
    },
    async requestPasswordReset(request, response) {
      await passwordResets.request(request.body.email);
      response.status(202).json({
        message: 'If an account exists for that email, a reset code will be sent.',
      });
    },
    async resetPassword(request, response) {
      await passwordResets.reset(request.body);
      response.json({ message: 'Password updated. Sign in with your new password.' });
    },
    async refresh(request, response) {
      sendSession(response, await sessions.rotate(request.cookies[REFRESH_COOKIE]));
    },
    async logout(request, response) {
      await sessions.revoke(request.cookies[REFRESH_COOKIE], getBearer(request));
      response.clearCookie(REFRESH_COOKIE, cookie);
      response.status(204).end();
    },
    async me(request, response) {
      response.json({ user: await profiles.get(request.userId) });
    },
  };
}
