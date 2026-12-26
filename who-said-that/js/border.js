// The hand-drawn border. Each little drawing is a flat colour printed slightly off its ink line.
// Screens with class "framed" get a full frame, the others a single row along the top.
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const petals = repeat(8, (i) => `<ellipse cy="-6" rx="2.3" ry="4.6" transform="rotate(${i * 45})"/>`);
const rays = repeat(12, (i) => `<path d="M0-7.5V${i % 2 ? -9.5 : -11.5}" transform="rotate(${i * 30})"/>`);
const shape = (d, more = '') => [`<path d="${d}"/>`, `<path d="${d}${more}"/>`];

// [colour, ink line], drawn from -12 to 12
const DRAWINGS = {
  daisy: [petals, petals + '<circle r="2.6"/>'],
  poppy: ['<circle r="9"/>', '<path d="M0-9C-9-13-13-3-9 0-13 7-4 13 0 8 4 13 13 7 9 0 13-3 9-13 0-9z"/><circle r="3"/><path d="M0-5v-2M4-3l2-1M4 3l2 1M0 5v2M-4 3l-2 1M-4-3l-2-1"/>'],
  tulip: shape('M-6-9Q-8 2 0 3 8 2 6-9L3-5 0-11-3-5z', 'M0 3v9M0 11Q-7 10-8 4-1 4 0 11M0 9Q6 8 7 3'),
  bubble: shape('M-10-2C-10-11 10-11 10-2 10 5 2 6-1 5L-7 10-6 4Q-10 2-10-2z', 'M-5-3h10M-4 1h6'),
  question: shape('M-10-2C-10-11 10-11 10-2 10 5 2 6-1 5L-7 10-6 4Q-10 2-10-2z', 'M-2.5-4Q-2-7 1-6.5 4-5 1-2.5 0-2 0-.5M0 2v.2'),
  moon: shape('M3-10A10 10 0 1 0 10 4 8 8 0 1 1 3-10z', 'M7-7v4M5-5h4'),
  sun: ['<circle r="5.5"/>', '<circle r="5.5"/>' + rays],
  bolt: shape('M3-11L-6 2h5l-2 9L7-3H1z'),
  cup: shape('M-8-3H6L4 8q0 2-3 2h-4q-3 0-3-2z', 'M6-1q6 0 5 4-1 3-6 3M-4-6q-2-2 0-5M1-6q-2-2 0-5'),
  umbrella: shape('M-10 0Q-8-10 0-10 8-10 10 0 7-3 4 0 0-3-4 0-7-3-10 0z', 'M0-12V8q0 3 3 3 2 0 2-3M-4 0Q-4-7 0-10 4-7 4 0'),
  key: ['<circle cy="-6" r="5"/>', '<circle cy="-6" r="5"/><circle cy="-6" r="1.5"/><path d="M0-1v12M0 6h5v3M0 10h4"/>'],
  star: shape('M0-11L2-2 11 0 2 2 0 11-2 2-11 0-2-2z', 'M6-6l2-2M-6-6l-2-2M6 6l2 2M-6 6l-2 2'),
  sprig: shape('M0 3Q-9 2-9-5 0-5 0 3zM0 0Q9-1 9-8 0-8 0 0z', 'M0 11V-9M0 8Q6 8 7 3'),
};
const ORDER = ['daisy', 'moon', 'sprig', 'bubble', 'tulip', 'poppy', 'key', 'daisy', 'question', 'bolt', 'sprig', 'poppy', 'cup', 'star', 'tulip', 'umbrella', 'bubble', 'daisy', 'sun', 'sprig'];
const INKS = ['#ff7d66', '#6fd3c3', '#ffb3cb', '#ffd569', '#8ba4ff'];

function draw(svg, framed) {
  const { clientWidth: W, clientHeight: H } = svg;
  if (!W || !H) return;
  const band = parseFloat(getComputedStyle(svg).borderSpacing); // the --band size from style.css, in pixels
  const m = band / 2;
  const nx = Math.max(2, Math.round((W - band) / (band * 0.95)));
  const ny = Math.max(2, Math.round((H - band) / (band * 0.95)));
  const dx = (W - band) / nx;
  const dy = (H - band) / ny;
  const spots = [];
  for (let i = 0; i < nx + (framed ? 0 : 1); i++) spots.push([m + i * dx, m]);
  if (framed) {
    for (let i = 0; i < ny; i++) spots.push([W - m, m + i * dy]);
    for (let i = 0; i < nx; i++) spots.push([W - m - i * dx, H - m]);
    for (let i = 0; i < ny; i++) spots.push([m, H - m - i * dy]);
  }
  const corners = framed ? [0, nx, nx + ny, 2 * nx + ny] : [];
  let next = 0;
  const art = spots.map(([x, y], i) => {
    const corner = corners.includes(i);
    const [colour, line] = DRAWINGS[corner ? 'poppy' : ORDER[next++ % ORDER.length]];
    const ink = corner ? INKS[(corners.indexOf(i) % 2) * 2] : INKS[(i * 2 + Math.floor(i / 5)) % INKS.length];
    const size = (band / 24) * (corner ? 0.92 : 0.74);
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((i * 37) % 25) - 12}) scale(${size.toFixed(3)})"><g fill="${ink}" transform="translate(1.1 1)">${colour}</g><g fill="none" stroke="#fbf1dc" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${line}</g></g>`;
  });
  if (framed) art.push(`<rect x="${band}" y="${band}" width="${W - 2 * band}" height="${H - 2 * band}" rx="6" fill="none" stroke="#fbf1dc" stroke-width="1.8"/>`);
  svg.innerHTML = `<g filter="url(#ink)">${art.join('')}</g>`;
}

export function setupBorders() {
  const resized = new ResizeObserver((entries) => entries.forEach(({ target }) => draw(target, target.parentElement.classList.contains('framed'))));
  document.querySelectorAll('.screen').forEach((screen) => {
    screen.insertAdjacentHTML('afterbegin', '<svg class="border" aria-hidden="true"></svg>');
    resized.observe(screen.firstElementChild);
  });
}
