// Protected API me bearer JWT parse hota hai. Session service PostgreSQL se
// revocation check karti hai, isliye logout existing access token ko bhi invalidate karta hai.
export function getBearer(request) {
  return /^Bearer ([^ ]+)$/i.exec(request.get('Authorization') ?? '')?.[1];
}

export function authenticate(sessions) {
  return async (request, _response, next) => {
    request.userId = await sessions.authenticate(getBearer(request));
    next();
  };
}

// Public campaign pages session milne par founder ko private terms dikhati hain,
// lekin anonymous visitors ko valid campaign padhne se block nahi karti.
export function authenticateOptional(sessions) {
  return async (request, _response, next) => {
    try {
      request.userId = await sessions.authenticate(getBearer(request));
    } catch {
      request.userId = undefined;
    }
    next();
  };
}
