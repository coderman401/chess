// Presence: when a seated player counts as away. Shared by publicState (game.js) and the
// abandon rule (session.js); kept separate so neither imports the other for it.

export const HEARTBEAT_STALE_MS = 15000;

/**
 * Server time since which `player` has been away, or null while present: since the disconnect,
 * or since the last heartbeat once that is older than HEARTBEAT_STALE_MS (a socket that died
 * without a disconnect event, e.g. on a recycled Vercel instance).
 */
export function awaySince(player, now) {
  if (!player.connected) return player.disconnectedAt;
  if (now - player.lastSeen > HEARTBEAT_STALE_MS) return player.lastSeen;
  return null;
}
