// Notification commit ke baad private user room ko refresh signal milta hai. Offline user DB se padhta hai.
export async function notifyConnectedUser(redis, userId) {
  if (!redis) return;
  try {
    await redis.publish(
      'venturebid:campaign-events',
      JSON.stringify({ type: 'notification:new', userId }),
    );
  } catch {
    console.error('Notification refresh signal unavailable');
  }
}
