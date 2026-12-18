import { AppError } from '../utils/app-error.js';

export function validateBody(schema) {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Check the submitted fields.',
          result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
        ),
      );
    }
    request.body = result.data;
    next();
  };
}
