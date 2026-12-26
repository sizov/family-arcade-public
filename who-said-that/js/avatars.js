// Player emblems: a symbol, a colour set and a frame, e.g. "moth.rosewater.rays".
// That short text is what travels between devices. Each device draws the picture itself.
// To add a symbol, colour or frame, add a line to the lists below. Drawings use a 100 x 100 square.

const both = (s) => s + `<g transform="matrix(-1 0 0 1 100 0)">${s}</g>`; // draw the left half, mirror the right
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const at = (angle, r) => `${(50 + Math.cos(angle) * r).toFixed(1)} ${(50 + Math.sin(angle) * r).toFixed(1)}`;

// k = line colour, a = second colour
export const SYMBOLS = {
  moth: (k, a) => both(`<path d="M49 42C40 24 20 20 13 29 11 44 28 57 48 54z" fill="${a}"/><path d="M48 55C32 54 23 66 30 77 41 80 48 68 49 60z" fill="${a}"/><circle cx="29" cy="38" r="5" fill="${k}"/><path d="M46 48L20 32M46 51L22 44M45 58L33 72M49 33C46 24 41 20 35 19" fill="none"/>`) + `<path d="M50 32q5 7 3 24l-3 16-3-16q-2-17 3-24z" fill="${k}"/>`,
  rose: (k, a) => `<path d="M50 60q3 14 0 28" fill="none"/><path d="M51 78q14-1 18-13-15 0-18 13zM50 82q-13-2-16-13 14 1 16 13z" fill="${a}"/><path d="M50 15C66 11 76 25 72 39 69 55 58 61 50 61S31 55 28 39C24 25 34 11 50 15z" fill="${a}"/><path d="M50 32c6-2 8 6 2 8-8 2-13-6-8-12 7-8 21-3 20 9M28 37c5 15 24 20 36 0M36 53c12 6 28 0 36-15M34 25c4-7 12-9 18-6" fill="none"/>`,
  mask: (k, a) => `<path d="M50 38C40 26 22 26 11 33 11 52 20 68 34 68 43 68 46 58 50 58S57 68 66 68C80 68 89 52 89 33 78 26 60 26 50 38z" fill="${a}"/>` + both(`<path d="M20 45Q31 37 42 49 31 58 20 45z" fill="${k}"/><path d="M17 37q12-7 25 3" fill="none"/>`) + `<path d="M50 40v10" fill="none"/>`,
  moon: (k, a) => `<path d="M56 15A36 36 0 1 0 85 62 30 30 0 1 1 56 15z" fill="${a}"/><path d="M28 34q-9 14-2 30M34 30q-10 18 2 38M42 70q8 7 18 7" fill="none"/><path d="M69 27l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="${k}"/>`,
  serpent: (k, a) => `<path d="M30 80C62 92 84 68 54 55 24 43 32 18 62 25" fill="none" stroke-width="13"/><path d="M34 81C62 89 78 68 52 55 28 43 36 22 60 25" fill="none" stroke="${a}" stroke-width="4" stroke-dasharray="1 7"/><path d="M58 17q14-2 20 9-9 9-21 6z" fill="${k}"/><circle cx="67" cy="23" r="2" fill="${a}" stroke="none"/><path d="M78 27l7 2M85 29l4-2M85 29l3 4" stroke-width="2"/>`,
  flame: (k, a) => `<path d="M52 11C56 30 77 40 75 63 73 79 63 87 50 87S25 79 25 62C25 50 36 46 37 32 44 37 46 43 46 48 54 39 55 25 52 11z" fill="${a}"/><path d="M51 50C53 60 63 63 61 73 60 80 55 83 50 83S39 79 39 72C39 65 47 62 51 50z" fill="${k}"/><path d="M33 66q-1-8 5-14M68 64q1-9-6-17" fill="none"/>`,
  key: (k, a) => `<path d="M50 44v42M50 70h13v7M50 82h10M43 45h14" fill="none" stroke-width="6"/><circle cx="50" cy="19" r="8" fill="${a}"/><circle cx="37" cy="32" r="8" fill="${a}"/><circle cx="63" cy="32" r="8" fill="${a}"/><circle cx="50" cy="31" r="4" fill="${k}"/>`,
  hourglass: (k, a) => `<path d="M31 21C31 42 47 44 47 50S31 60 31 79H69C69 60 53 57 53 50S69 42 69 21z" fill="${a}"/><path d="M37 34q13 5 26 0-4 9-13 13-9-4-13-13zM35 77q4-13 15-15 11 2 15 15zM50 47v14" fill="${k}"/><path d="M27 19h46M27 81h46" stroke-width="6"/>`,
};

// background, line colour, second colour
export const COLOURS = {
  ember: ['#ff7d66', '#0a1550', '#ffe3cb'],
  bone: ['#fbf1dc', '#0a1550', '#ff8f7a'],
  lagoon: ['#6fd3c3', '#08123f', '#fbf1dc'],
  rosewater: ['#ffb3cb', '#5c0f35', '#fff3e6'],
  oxblood: ['#8e1f3d', '#ffe3cf', '#dd5168'],
  saffron: ['#ffd569', '#33104d', '#ff9468'],
};

export const FRAMES = {
  plain: () => '<circle cx="50" cy="50" r="46" fill="none"/>',
  rays: () => `<path d="${repeat(40, (i) => `M${at((i * Math.PI) / 20, i % 2 ? 53 : 50)}L${at((i * Math.PI) / 20, 58)}`)}"/><circle cx="50" cy="50" r="47" fill="none"/>`,
  beads: (k) => repeat(28, (i) => `<circle r="2.3" transform="translate(${at((i * Math.PI) / 14, 54)})" fill="${k}" stroke="none"/>`) + '<circle cx="50" cy="50" r="48" fill="none"/>',
  laurel: (k, a) => both(repeat(9, (i) => {
    const t = Math.PI / 2 + 0.22 + i * 0.29;
    return `<path transform="translate(${at(t, 53)}) rotate(${(t * 57.3 + 62).toFixed(1)})" d="M0 0q5-5 11 0-6 5-11 0z" fill="${a}" stroke-width="1.5"/>`;
  })) + '<circle cx="50" cy="50" r="46" fill="none" stroke-width="1.5"/>',
};

export const PARTS = { symbol: SYMBOLS, colour: COLOURS, frame: FRAMES };
const LISTS = Object.values(PARTS).map((part) => Object.keys(part));

// Text from another device: returns it only if it names three things we know, otherwise ''.
export function cleanAvatar(text) {
  const parts = typeof text === 'string' ? text.split('.') : [];
  return parts.length === 3 && parts.every((p, i) => LISTS[i].includes(p)) ? text : '';
}

export function randomAvatar(random = Math.random) {
  return LISTS.map((list) => list[Math.floor(random() * list.length)]).join('.');
}

// For a player whose device runs an older version and sends no emblem.
export const fallbackAvatar = (i) => LISTS.map((list) => list[i % list.length]).join('.');

export function drawAvatar(text) {
  const [symbol, colour, frame] = (cleanAvatar(text) || fallbackAvatar(0)).split('.');
  const [ground, k, a] = COLOURS[colour];
  return `<svg viewBox="-14 -14 128 128" aria-hidden="true"><circle cx="50" cy="50" r="62" fill="${ground}" stroke="${k}" stroke-width="1.5"/><g stroke="${k}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${FRAMES[frame](k, a)}<g transform="translate(4 4) scale(.92)">${SYMBOLS[symbol](k, a)}</g></g></svg>`;
}
