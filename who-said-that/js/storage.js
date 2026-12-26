// Things remembered on this device.
// For testing several players in one browser, add ?player=2 (3, 4...) to the address:
// each number behaves like a separate device.
const who = new URLSearchParams(location.search).get('player') || '';
const PREFIX = `whosaid${who}:`;

export function load(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {} // private browsing: the game still works, it just can't remember
}
