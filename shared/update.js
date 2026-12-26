// For every game: always load the latest files, show the version, and offer an update.
//
// In the game's main.js:
//   import { VERSION } from './version.js';
//   import { setupUpdates } from '../../shared/update.js';
//   const checkVersion = setupUpdates({
//     version: VERSION,
//     versionUrl: new URL('./version.js', import.meta.url),
//     text: an element that shows "Version 3 (latest)",
//     button: a hidden button, shown when there is a newer version,
//   });
// Call checkVersion() whenever the home screen appears.

export function setupUpdates({ version, versionUrl, text, button }) {
  // Makes every refresh load the latest files, see sw.js. Not available over plain home Wi-Fi (http).
  navigator.serviceWorker?.register(new URL('../sw.js', import.meta.url)).catch(() => {});

  button.addEventListener('click', () => {
    button.disabled = true;
    button.textContent = 'Updating…';
    updateNow();
  });

  return async function checkVersion() {
    text.textContent = `Version ${version}`;
    const latest = await latestVersion(versionUrl);
    if (!latest) return;
    const old = latest !== version;
    text.textContent = `Version ${version}${old ? '' : ' (latest)'}`;
    button.hidden = !old;
    button.textContent = `Update to version ${latest}`;
  };
}

async function latestVersion(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return res.ok ? (await res.text()).match(/VERSION = '(\w+)'/)?.[1] ?? null : null;
  } catch {
    return null; // offline
  }
}

// Replace the browser's saved copy of every file of the game, then start again.
async function updateNow() {
  const files = performance.getEntriesByType('resource').map((e) => e.name.split('#')[0]);
  const ours = files.filter((url) => url.startsWith(location.origin + '/'));
  const page = location.href.split('#')[0];
  await Promise.allSettled([...new Set([page, ...ours])].map((url) => fetch(url, { cache: 'reload' })));
  location.reload();
}
