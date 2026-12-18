export function createUserController(profiles) {
  return {
    async me(request, response) {
      response.json({ user: await profiles.get(request.userId) });
    },
    async update(request, response) {
      response.json({ user: await profiles.update(request.userId, request.body) });
    },
    async avatar(request, response) {
      response.json({ user: await profiles.setAvatar(request.userId, request.file?.buffer) });
    },
  };
}
