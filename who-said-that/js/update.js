// Is a newer version of the game online? Browsers may keep old files for 10 minutes, so we ask directly.
import { VERSION } from './version.js';

export async function latestVersion() {
  try {
    const res = await fetch(new URL('./version.js', import.meta.url), { cache: 'no-store' });
    return res.ok ? (await res.text()).match(/VERSION = '(\w+)'/)?.[1] ?? null : null;
  } catch {
    return null; // offline
  }
}

// Replace the browser's saved copy of every file of the game, then start again.
export async function updateNow() {
  const files = performance.getEntriesByType('resource').map((e) => e.name.split('#')[0]);
  const ours = files.filter((url) => url.startsWith(location.origin + '/'));
  const page = location.href.split('#')[0];
  await Promise.allSettled([...new Set([page, ...ours])].map((url) => fetch(url, { cache: 'reload' })));
  location.reload();
}
