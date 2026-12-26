// Screens. Every time a new view arrives we show the screen for its phase.
import { MIN_PLAYERS, MAX_PLAYERS, QUESTION_CHOICES, MAX_ANSWER_LENGTH, MAX_NAME_LENGTH } from './config.js';
import * as session from './session.js';
import { normalizeCode } from './net.js';
import { load, save } from './storage.js';
import { sounds, unlock } from './sounds.js';
import { VERSION } from './version.js';
import { PARTS, drawAvatar, fallbackAvatar, randomAvatar } from './avatars.js';
import { setupBorders } from './border.js';
import { setupUpdates } from '../../shared/update.js';

const $ = (id) => document.getElementById(id);
const TITLE_INFO = {
  'Family Expert': 'made the most correct guesses',
  'Open Book': 'was the easiest to recognise',
  'Mystery Person': 'was the hardest to recognise',
};

let view = null;
let busy = false;

const checkVersion = setupUpdates({
  version: VERSION,
  versionUrl: new URL('./version.js', import.meta.url),
  text: $('version'),
  button: $('update'),
});

// ---------- Helpers ----------
function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text; // textContent, so answers can never inject HTML
  return node;
}

function show(screen) {
  document.querySelectorAll('.screen').forEach((s) => (s.hidden = s.id !== screen));
}

const player = (id) => view.players.find((p) => p.id === id);
const nameOf = (id) => (id === view.me ? 'You' : player(id)?.name ?? '?');

function names(ids) {
  const list = ids.map(nameOf);
  return list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
}

function avatar(id) {
  const a = el('span', 'avatar');
  const index = Math.max(0, view.players.findIndex((p) => p.id === id));
  a.innerHTML = drawAvatar(player(id)?.avatar || fallbackAvatar(index)); // drawn from our own list, never from received text
  return a;
}

// ---------- Choosing your emblem ----------
function renderPicker() {
  const mine = session.myAvatar().split('.');
  $('home-avatar-picture').innerHTML = $('picker-picture').innerHTML = drawAvatar(session.myAvatar());
  $('picker-parts').replaceChildren(
    ...Object.entries(PARTS).map(([part, options], i) => {
      const group = el('div', 'picker-row');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', part);
      group.append(
        ...Object.keys(options).map((name) => {
          const value = mine.with(i, name).join('.');
          const b = el('button');
          b.id = `pick-${name}`;
          b.innerHTML = drawAvatar(value);
          b.setAttribute('aria-label', name);
          b.setAttribute('aria-pressed', name === mine[i]);
          b.onclick = () => {
            session.setAvatar(value);
            renderPicker();
            $(b.id).focus({ preventScroll: true });
          };
          return b;
        })
      );
      return group;
    })
  );
}

function openPicker() {
  renderPicker();
  $('picker').showModal();
}

$('home-avatar').onclick = openPicker;
$('picker-shuffle').onclick = () => {
  session.setAvatar(randomAvatar());
  renderPicker();
};
$('picker-done').onclick = () => $('picker').close();
$('picker').onclick = (e) => e.target === $('picker') && $('picker').close(); // tapped beside it

function waitingText() {
  const waiting = view.players.filter((p) => !p.done);
  return waiting.length ? `Waiting for ${names(waiting.map((p) => p.id)).replace(/\bYou\b/, 'you')}` : '';
}

// ---------- Home ----------
function homeMessage(text) {
  $('home-message').textContent = text;
}

function showHome(message = '') {
  view = null;
  letScreenSleep();
  homeMessage(message);
  const last = session.resumable();
  $('resume').hidden = !last;
  if (last) $('resume').textContent = `Return to game ${last.code}`;
  show('home');
  checkVersion();
}

async function connect(action) {
  if (busy) return;
  unlock();
  busy = true;
  homeMessage('Connecting…');
  document.querySelectorAll('#home button').forEach((b) => (b.disabled = true));
  try {
    await action();
  } catch (err) {
    homeMessage(err.message);
  } finally {
    busy = false;
    document.querySelectorAll('#home button').forEach((b) => (b.disabled = false));
  }
}

function nickname() {
  const name = $('name').value.trim();
  if (!name) {
    homeMessage('Type a nickname first.');
    $('name').focus();
    return null;
  }
  return name;
}

$('create').onclick = () => {
  const name = nickname();
  if (name) connect(() => session.host(name));
};

$('join-form').onsubmit = (e) => {
  e.preventDefault();
  const name = nickname();
  if (!name) return;
  const code = normalizeCode($('code').value);
  if (code.length < 4) return homeMessage('Type the 4-character code from the host.');
  connect(() => session.join(code, name));
};

$('resume').onclick = () => {
  const last = session.resumable();
  if (!last) return showHome('That game has finished.');
  connect(() => (last.role === 'host' ? session.host(last.name, true) : session.join(last.code, last.name)));
};

$('name').oninput = () => save('name', $('name').value.trim());
$('code').oninput = () => ($('code').value = normalizeCode($('code').value));

// ---------- Lobby ----------
function renderLobby() {
  const host = session.isHost();
  $('lobby-code').textContent = session.roomCode();
  $('lobby-count').textContent = `${view.players.length} of up to ${MAX_PLAYERS} players`;
  $('lobby-players').replaceChildren(
    ...view.players.map((p) => {
      const li = el('li');
      li.append(avatar(p.id), el('span', 'grow', p.name + (p.id === view.me ? ' (you)' : '')));
      if (p.id === view.me) {
        const b = el('button', 'link', 'Change emblem');
        b.onclick = openPicker;
        li.append(b);
      }
      return li;
    })
  );
  $('lobby-host').hidden = !host;
  $('lobby-wait').hidden = host;
  $('lobby-wait').textContent = `${view.numQuestions} questions each. Waiting for the host to start…`;
  $('num-questions').replaceChildren(
    ...QUESTION_CHOICES.map((n) => {
      const b = el('button', 'choice', String(n));
      b.setAttribute('aria-pressed', n === view.numQuestions);
      b.onclick = () => session.hostActions.setNumQuestions(n);
      return b;
    })
  );
  const missing = MIN_PLAYERS - view.players.length;
  $('start').disabled = missing > 0;
  $('start').textContent = missing > 0 ? `Need ${missing} more player${missing > 1 ? 's' : ''}` : 'Start game';
}

$('start').onclick = () => session.hostActions.start();
$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}#${session.roomCode()}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Who Said That?', text: 'Join our game', url });
    else {
      await navigator.clipboard.writeText(url);
      $('share').textContent = 'Link copied';
      setTimeout(() => ($('share').textContent = 'Share link'), 2000);
    }
  } catch {} // sharing was cancelled
};

// ---------- Answer ----------
let formFor = '';

function renderAnswer() {
  // Build the form once per game: a new view must not wipe what someone is typing.
  const key = `${session.roomCode()}-${view.gameNo}`;
  const me = player(view.me);
  if (formFor !== key) {
    formFor = key;
    const draft = load('draft');
    $('questions').replaceChildren(
      ...view.questions.map((q, i) => {
        const label = el('label', 'slip');
        const input = el('input');
        input.maxLength = MAX_ANSWER_LENGTH;
        input.autocomplete = 'off';
        input.placeholder = 'Your answer';
        input.enterKeyHint = i + 1 < view.questions.length ? 'next' : 'done';
        input.value = draft?.key === key ? draft.answers[i] ?? '' : '';
        label.append(el('span', '', `${i + 1}. ${q}`), input);
        return label;
      })
    );
    $('answer-message').textContent = '';
    scrollTo(0, 0);
  }
  $('submit').textContent = "I'm done"; // also resets "Sending…" if the answers never arrived
  $('answer-form').hidden = me.done;
  $('answer-done').hidden = !me.done;
  $('answer-title').textContent = me.done ? 'Answers in!' : 'Secret answers';
  $('answer-progress').textContent = `${view.players.filter((p) => p.done).length} of ${view.players.length} finished`;
  $('answer-waiting').textContent = me.done ? waitingText() : '';
  $('answer-skip').hidden = !session.isHost() || !me.done || view.players.filter((p) => p.done).length < 2;
}

const inputs = () => [...$('questions').querySelectorAll('input')];

$('questions').oninput = () => save('draft', { key: formFor, answers: inputs().map((i) => i.value) });

$('answer-form').onsubmit = (e) => {
  e.preventDefault();
  unlock();
  const empty = inputs().find((i) => !i.value.trim());
  if (empty) {
    // The keyboard's Next button also lands here: jump to the next empty answer.
    if (document.activeElement?.tagName !== 'INPUT') $('answer-message').textContent = 'Every question needs an answer.';
    empty.focus();
    return;
  }
  $('submit').textContent = 'Sending…';
  session.submitAnswers(view.gameNo, inputs().map((i) => i.value));
};

// ---------- Guess and reveal ----------
let cardKey = '';
let pick = null;

function renderCard() {
  const { card, reveal } = view;
  const key = `${session.roomCode()}-${view.gameNo}-${view.phase}-${card.index}`;
  if (cardKey !== key) {
    // Build the buttons once per card, so a new view can't swallow a tap.
    cardKey = key;
    pick = null;
    $('card-count').textContent = `${reveal ? 'Reveal' : 'Answer'} ${card.index + 1} of ${card.total}`;
    $('card-question').textContent = card.question;
    $('card-text').textContent = card.text;
    $('candidates').replaceChildren(
      ...card.candidates.map((id) => {
        const b = el('button', 'candidate');
        b.dataset.id = id;
        b.disabled = true; // for a moment, so a tap meant for the previous card doesn't count here
        setTimeout(() => (b.disabled = false), 400);
        b.append(avatar(id), el('span', '', player(id).name));
        b.onclick = () => {
          unlock();
          pick = id;
          markPick();
          session.guess(view.gameNo, view.card.index, id);
        };
        return b;
      })
    );
    $('slip').classList.remove('deal');
    void $('slip').offsetWidth; // restart the animation
    $('slip').classList.add('deal');
    scrollTo(0, 0);
    if (!reveal) sounds.card();
  }
  if (card.myGuess && !pick) pick = card.myGuess;
  $('guess-part').hidden = !!reveal;
  $('reveal-part').hidden = !reveal;
  if (reveal) renderReveal();
  else {
    $('guess-title').textContent = card.mine ? 'This one is yours! Tap anyone, to bluff' : 'Who said that?';
    $('guess-waiting').textContent = player(view.me).done ? `${waitingText()}. You can still change your mind.` : '';
    $('guess-skip').hidden = !session.isHost() || !player(view.me).done;
    markPick();
  }
}

function markPick() {
  document.querySelectorAll('.candidate').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === pick));
}

let revealedKey = '';

function renderReveal() {
  const { authors, guesses } = view.reveal;
  const mine = authors.includes(view.me);
  const right = authors.includes(guesses[view.me]);
  $('reveal-author').textContent = mine && authors.length === 1 ? 'It was you!' : `It was ${names(authors).replace('You', 'you')}!`;
  $('reveal-emblems').replaceChildren(...authors.map(avatar));
  $('reveal-guesses').replaceChildren(
    ...view.players.map((p) => {
      const li = el('li');
      const target = guesses[p.id];
      const isAuthor = authors.includes(p.id);
      const ok = !isAuthor && authors.includes(target);
      const said = isAuthor ? 'wrote it' : target ? `guessed ${target === view.me ? 'you' : player(target)?.name}` : 'no guess';
      li.append(avatar(p.id), el('span', 'grow', `${nameOf(p.id)} ${said}`), el('b', ok ? 'ok' : '', ok ? '+1' : ''));
      return li;
    })
  );
  $('next').hidden = !session.isHost();
  $('next').textContent = view.card.index + 1 < view.card.total ? 'Next reveal' : 'See the results';
  $('reveal-wait').hidden = session.isHost();
  if (revealedKey !== cardKey) {
    revealedKey = cardKey;
    if (!mine) (right ? sounds.right : sounds.wrong)();
    scrollTo(0, 0);
  }
}

$('answer-skip').onclick = $('guess-skip').onclick = () => session.hostActions.skip();
$('next').onclick = () => session.hostActions.next();

// ---------- Results ----------
let resultsFor = '';

function renderResults() {
  const ranking = [...view.players].sort((a, b) => b.score - a.score);
  $('titles').replaceChildren(
    ...view.titles.map(({ title, ids }) => {
      const why = TITLE_INFO[title];
      const box = el('div', 'title-card');
      const text = el('div');
      text.append(el('b', '', title), el('div', 'who', names(ids)), el('small', '', ids.length > 1 || ids[0] === view.me ? why.replace('was', 'were') : why));
      const emblems = el('span', 'emblems');
      emblems.append(...ids.map(avatar));
      box.append(emblems, text);
      return box;
    })
  );
  $('ranking').replaceChildren(
    ...ranking.map((p) => {
      const li = el('li');
      const place = 1 + ranking.filter((q) => q.score > p.score).length;
      li.append(el('span', 'place', place), avatar(p.id), el('span', 'grow', nameOf(p.id)), el('b', '', p.score));
      return li;
    })
  );
  $('again').hidden = !session.isHost();
  $('results-wait').hidden = session.isHost();
  const key = `${session.roomCode()}-${view.gameNo}`;
  if (resultsFor !== key) {
    resultsFor = key;
    save('draft', null);
    sounds.results();
    scrollTo(0, 0);
  }
}

$('again').onclick = () => session.hostActions.again();

// ---------- Leaving ----------
document.querySelectorAll('[data-leave]').forEach((b) => {
  b.onclick = () => {
    const question = session.isHost() ? 'End the game for everyone?' : 'Leave the game?';
    if (confirm(question)) session.leave();
  };
});

// ---------- Keep the screen on (needs https or localhost) ----------
let wakeLock = null;

async function keepScreenOn() {
  if (wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => (wakeLock = null));
  } catch {} // e.g. low battery
}

function letScreenSleep() {
  wakeLock?.release();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (view) keepScreenOn();
  else checkVersion();
});

// ---------- Start ----------
session.init({
  view(v) {
    view = v;
    keepScreenOn();
    homeMessage('');
    const screens = {
      lobby: ['lobby', renderLobby],
      answer: ['answer', renderAnswer],
      guess: ['card', renderCard],
      reveal: ['card', renderCard],
      results: ['results', renderResults],
    };
    const [screen, render] = screens[v.phase];
    render();
    show(screen);
  },
  notice(text) {
    $('notice').textContent = text;
    $('notice').hidden = !text;
  },
  ended: showHome,
});

setupBorders();
renderPicker();
$('name').maxLength = MAX_NAME_LENGTH;
$('name').value = load('name', '');
$('code').value = normalizeCode(location.hash.slice(1)); // from a shared link
showHome();
