// Express parsing, validation aur service errors ko public JSON me badalta
// hai. Unexpected failures ke details sirf server-side diagnostic me rehte hain.
import { MulterError } from 'multer';
import { AppError } from '../utils/app-error.js';

export function notFound(_request, _response, next) {
  next(new AppError(404, 'NOT_FOUND', 'This endpoint does not exist.'));
}

export function handleError(error, _request, response, next) {
  if (response.headersSent) return next(error);
  if (error instanceof AppError) {
    return response.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details },
    });
  }
  if (error instanceof MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return response.status(tooLarge ? 413 : 400).json({
      error: {
        code: tooLarge ? 'AVATAR_TOO_LARGE' : 'INVALID_UPLOAD',
        message: tooLarge ? 'The image must be 5 MB or smaller.' : 'Upload one image as avatar.',
      },
    });
  }
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
    const tooLarge = error.type === 'entity.too.large';
    return response.status(tooLarge ? 413 : 400).json({
      error: {
        code: tooLarge ? 'BODY_TOO_LARGE' : 'INVALID_JSON',
        message: tooLarge ? 'Request body is too large.' : 'Request body must be valid JSON.',
      },
    });
  }
  if (error.name === 'PrismaClientKnownRequestError' && error.code === 'P2028') {
    console.error('Database transaction unavailable', { code: error.code });
    return response.status(503).json({
      error: { code: 'DATABASE_BUSY', message: 'The database is temporarily busy. Please retry.' },
    });
  }
  // Prisma/provider messages request values include kar sakte hain; logs me sirf error class aur code rakho.
  console.error('Request failed', { name: error.name, code: error.code });
  return response.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'The request could not be completed.' },
  });
}
