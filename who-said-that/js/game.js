// The rules of the game. No screens and no network in here, so it is easy to test.
//
// The host's device keeps one `state` object. Everyone else only ever gets viewFor(state, id):
// what that one player is allowed to see. The author of an answer is never in a view before the reveal.
//
// Phases: lobby → answer → guess (every card) → reveal (every card) → results → lobby
// Nothing is revealed or scored until everyone has guessed the whole pile.
import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  QUESTION_CHOICES,
  DEFAULT_QUESTIONS,
  MAX_ANSWER_LENGTH,
  MAX_NAME_LENGTH,
  POINTS_PER_CORRECT_GUESS,
} from './config.js';
import { cleanAvatar } from './avatars.js';

export function newState() {
  return {
    phase: 'lobby',
    rev: 0, // goes up with every change, so devices can ignore old news
    gameNo: 0,
    nextId: 1,
    players: [], // { id, token, name, avatar, away }
    numQuestions: DEFAULT_QUESTIONS,
    questions: [],
    answers: {}, // player id -> [answer to question 0, 1, ...]
    cards: [], // { question, text, authors: [player id] }
    index: 0,
    guesses: {}, // for the current card: player id -> guessed player id
    scores: {},
    history: [], // guessed cards, in card order: { authors, guesses }
  };
}

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const clean = (text, max) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max).trim();

// Small tidy-up so that a capital letter or full stop doesn't give the author away.
export function tidyAnswer(text) {
  const t = clean(text, MAX_ANSWER_LENGTH).replace(/([^.])\.$/, '$1');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// "Pizza!" and "pizza" are the same answer.
function sameKey(text) {
  const key = text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return key || text; // e.g. an answer made of emoji
}

// ---------- Players ----------
// `token` is a secret that lets the same device come back to its place.
// Returns { player } or { refused: 'full' | 'busy' }.
export function join(state, token, name, avatar) {
  const existing = state.players.find((p) => p.token === token);
  if (existing) {
    existing.away = false;
    setAvatar(state, existing.id, avatar);
    return { player: existing };
  }
  if (state.phase !== 'lobby') return { refused: 'busy' };
  if (state.players.length >= MAX_PLAYERS) return { refused: 'full' };
  const wanted = clean(name, MAX_NAME_LENGTH) || 'Player';
  let unique = wanted;
  const taken = (n) => state.players.some((p) => p.name.toLowerCase() === n.toLowerCase());
  for (let i = 2; taken(unique); i++) unique = `${wanted} ${i}`;
  const player = { id: 'p' + state.nextId++, token, name: unique, avatar: cleanAvatar(avatar), away: false };
  state.players.push(player);
  return { player };
}

// Only a picture, so it may change at any time. Unknown values are ignored.
export function setAvatar(state, id, avatar) {
  const p = state.players.find((x) => x.id === id);
  if (p) p.avatar = cleanAvatar(avatar) || p.avatar || '';
}

// In the lobby a player simply disappears. During a game we keep their place.
export function leave(state, id) {
  if (state.phase === 'lobby') state.players = state.players.filter((p) => p.id !== id);
  else {
    const p = state.players.find((x) => x.id === id);
    if (p) p.away = true;
  }
}

// ---------- Playing ----------
export function setNumQuestions(state, n) {
  if (state.phase === 'lobby' && QUESTION_CHOICES.includes(n)) state.numQuestions = n;
}

export function canStart(state) {
  return state.phase === 'lobby' && state.players.length >= MIN_PLAYERS;
}

// Our own questions first, then the starter pack. Skips ones used in earlier games while it can.
export function pickQuestions(own, starter, used, count, random = Math.random) {
  const fresh = (list) => shuffle(list.filter((q) => !used.includes(q)), random);
  const seen = shuffle([...own, ...starter].filter((q) => used.includes(q)), random);
  return [...new Set([...fresh(own), ...fresh(starter), ...seen])].slice(0, count);
}

export function start(state, questions) {
  if (!canStart(state)) return;
  state.phase = 'answer';
  state.gameNo++;
  state.questions = questions;
  state.answers = {};
  state.cards = [];
  state.index = 0;
  state.guesses = {};
  state.history = [];
  state.scores = Object.fromEntries(state.players.map((p) => [p.id, 0]));
}

export function submitAnswers(state, id, answers, random = Math.random) {
  if (state.phase !== 'answer' || !Array.isArray(answers) || !state.players.some((p) => p.id === id)) return;
  const tidy = state.questions.map((_, i) => tidyAnswer(answers[i]));
  if (tidy.some((a) => !a)) return; // every question needs an answer
  state.answers[id] = tidy;
  if (state.players.every((p) => state.answers[p.id])) startGuessing(state, random);
}

function startGuessing(state, random) {
  const cards = new Map();
  for (const [id, answers] of Object.entries(state.answers)) {
    answers.forEach((text, question) => {
      const key = question + ':' + sameKey(text);
      if (cards.has(key)) cards.get(key).authors.push(id); // same answer twice → one card, two authors
      else cards.set(key, { question, text, authors: [id] });
    });
  }
  state.cards = shuffle([...cards.values()], random);
  state.index = 0;
  state.guesses = {};
  state.phase = 'guess';
}

// Players you can pick: everyone who wrote answers, except yourself.
const candidates = (state, id) => state.players.filter((p) => p.id !== id && state.answers[p.id]).map((p) => p.id);

export function guess(state, id, cardIndex, target) {
  if (state.phase !== 'guess' || cardIndex !== state.index) return; // too late: that card is gone
  if (!state.players.some((p) => p.id === id) || !candidates(state, id).includes(target)) return;
  state.guesses[id] = target;
  if (state.players.every((p) => state.guesses[p.id])) finishCard(state);
}

// Keep the guesses for later and move on. After the last card the reveals begin.
function finishCard(state) {
  state.history.push({ authors: state.cards[state.index].authors, guesses: state.guesses });
  state.guesses = {};
  if (state.index + 1 < state.cards.length) state.index++;
  else {
    state.phase = 'reveal';
    state.index = 0;
    scoreCard(state);
  }
}

function scoreCard(state) {
  const { authors, guesses } = state.history[state.index];
  for (const [id, target] of Object.entries(guesses)) {
    if (!authors.includes(id) && authors.includes(target)) state.scores[id] += POINTS_PER_CORRECT_GUESS;
  }
}

// The host moves on to the next reveal.
export function next(state) {
  if (state.phase !== 'reveal') return;
  if (state.index + 1 < state.cards.length) {
    state.index++;
    scoreCard(state);
  } else state.phase = 'results';
}

export function canSkip(state) {
  if (state.phase === 'answer') return Object.keys(state.answers).length >= 2;
  return state.phase === 'guess';
}

// The host decides not to wait for someone.
export function skipWaiting(state, random = Math.random) {
  if (!canSkip(state)) return;
  if (state.phase === 'answer') startGuessing(state, random);
  else finishCard(state);
}

export function backToLobby(state) {
  if (state.phase !== 'results') return;
  state.phase = 'lobby';
  state.players = state.players.filter((p) => !p.away);
}

// ---------- Titles ----------
export function titles(state) {
  const top = Math.max(0, ...state.players.map((p) => state.scores[p.id]));
  const result = [];
  if (top > 0) {
    result.push({ title: 'Family Expert', ids: state.players.filter((p) => state.scores[p.id] === top).map((p) => p.id) });
  }
  // How often was each author found out, out of all the guesses made about their answers?
  const rates = [];
  for (const p of state.players) {
    let chances = 0;
    let hits = 0;
    for (const { authors, guesses } of state.history) {
      if (!authors.includes(p.id)) continue;
      for (const [id, target] of Object.entries(guesses)) {
        if (authors.includes(id)) continue; // bluffing doesn't count
        chances++;
        if (target === p.id) hits++;
      }
    }
    if (chances) rates.push({ id: p.id, rate: hits / chances });
  }
  const max = Math.max(...rates.map((r) => r.rate));
  const min = Math.min(...rates.map((r) => r.rate));
  if (rates.length && max > min) {
    result.push({ title: 'Open Book', ids: rates.filter((r) => r.rate === max).map((r) => r.id) });
    result.push({ title: 'Mystery Person', ids: rates.filter((r) => r.rate === min).map((r) => r.id) });
  }
  return result;
}

// ---------- What one player may see ----------
export function viewFor(state, id) {
  const { phase } = state;
  const done = (p) => (phase === 'answer' ? !!state.answers[p.id] : phase === 'guess' ? !!state.guesses[p.id] : false);
  const view = {
    phase,
    rev: state.rev,
    gameNo: state.gameNo,
    me: id,
    numQuestions: state.numQuestions,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar || '',
      away: p.away,
      done: done(p),
      score: state.scores[p.id] ?? 0,
    })),
  };
  if (phase === 'answer') view.questions = state.questions;
  if (phase === 'guess' || phase === 'reveal') {
    const card = state.cards[state.index];
    const guesses = phase === 'reveal' ? state.history[state.index].guesses : state.guesses;
    view.card = {
      index: state.index,
      total: state.cards.length,
      question: state.questions[card.question],
      text: card.text,
      mine: card.authors.includes(id),
      myGuess: guesses[id] ?? null,
      candidates: candidates(state, id),
    };
    if (phase === 'reveal') view.reveal = { authors: card.authors, guesses };
  }
  if (phase === 'results') view.titles = titles(state);
  return view;
}
