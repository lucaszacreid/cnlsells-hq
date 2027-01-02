import 'server-only';
import { autoEnd, binBoard, currentStream, streamStats } from './live';
import { syncRecent, tiktokConfigured, getAuth } from './tiktok';

/** Everything the live screen and the pop-up need, in one poll. */
export async function liveState() {
  await syncRecent();
  await autoEnd();
  const s = await currentStream();
  const a = await getAuth();
  return { connected: tiktokConfigured() && !!a?.access_token, live: s ? await streamStats(s) : null, board: await binBoard(), now: new Date().toISOString() };
}
