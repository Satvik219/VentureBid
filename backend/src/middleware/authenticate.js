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
