// Google Identity Services ka ID token login request me aata hai. Google
// library signature, issuer, audience aur expiry check karti hai. Invalid identity reject hoti hai.
import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../../utils/app-error.js';

export function createGoogleVerifier(clientId, client = new OAuth2Client(clientId)) {
  return async (credential) => {
    if (!clientId) throw new AppError(503, 'GOOGLE_UNAVAILABLE', 'Google sign-in is unavailable.');

    let payload;
    try {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      throw new AppError(401, 'INVALID_GOOGLE_CREDENTIAL', 'Google could not verify this sign-in.');
    }
    if (payload?.email_verified !== true || !payload.email || !payload.sub) {
      throw new AppError(401, 'INVALID_GOOGLE_CREDENTIAL', 'Google could not verify this sign-in.');
    }
    const email = payload.email.trim().toLowerCase();
    return {
      subject: payload.sub,
      email,
      name: payload.name?.trim().slice(0, 80) || email.split('@')[0].slice(0, 80),
      authoritativeEmail: email.endsWith('@gmail.com') || Boolean(payload.hd),
    };
  };
}
