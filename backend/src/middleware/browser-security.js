// Session cookies browser automatically bhejta hai. Exact Origin aur custom
// header dono check karte hain taaki dusri site form ya fetch se session na badal sake.
import { CSRF_HEADER, CSRF_VALUE } from '../constants/security.js';
import { AppError } from '../utils/app-error.js';

export function browserSecurity(allowedOrigins) {
  const origins = new Set(allowedOrigins);
  const denied = () => new AppError(403, 'ORIGIN_DENIED', 'The request origin is not allowed.');
  return {
    corsOrigin(origin, callback) {
      if (origin && !origins.has(origin)) return callback(denied());
      callback(null, Boolean(origin));
    },
    requireTrustedBrowser(request, _response, next) {
      if (!origins.has(request.get('Origin')) || request.get(CSRF_HEADER) !== CSRF_VALUE) {
        return next(denied());
      }
      next();
    },
  };
}
