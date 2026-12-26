// Connects the rules (game.js) to the network (net.js).
//
// The host's device runs the game. Whenever something changes it sends every player their own complete
// view of the game, so a device that missed something is up to date again after one message.
// Messages can get lost, so every few seconds each guest reports which view it has (sync), and repeats
// its answers or guess until a view confirms them.
//   guest → host : hello {token, name, avatar} · avatar {avatar} · answers {gameNo, answers} · guess {gameNo, index, target} · bye
//                  sync {rev}
//   host → guest : view {view} · who (please say hello) · full · busy · closed · hostaway
import * as G from './game.js';
import { hostRoom, joinRoom, randomId } from './net.js';
import { ourQuestions, starterQuestions } from './questions.js';
import { load, save } from './storage.js';
import { cleanAvatar, randomAvatar } from './avatars.js';

const SYNC_MS = 3000;
const RESUME_MS = 3 * 60 * 60 * 1000; // offer to continue a game for 3 hours

let token = load('token');
if (!token) save('token', (token = randomId()));

let avatar = cleanAvatar(load('avatar'));
if (!avatar) save('avatar', (avatar = randomAvatar()));

let on; // { view(view), notice(text), ended(text) }
let role = null; // 'host' | 'guest'
let room = null;
let state = null; // host only
let conns = new Map(); // host only: connection id -> player id
let lastRev = -1; // guest only
let pending = null; // guest only: { msg, done(view) }, sent but not confirmed yet
let syncTimer = 0;
let myName = '';

export const isHost = () => role === 'host';
export const roomCode = () => room?.code ?? '';
export const myAvatar = () => avatar;
export const init = (handlers) => (on = handlers);

export function resumable() {
  const last = load('last');
  return last && Date.now() - last.at < RESUME_MS ? last : null;
}

const remember = () => save('last', { role, code: room.code, name: myName, at: Date.now() });

// ---------- Host ----------
export async function host(name, resume = false) {
  const saved = resume ? load('hosted') : null;
  if (resume && !saved) throw new Error('That game is no longer saved on this device.');
  const opened = await hostRoom({
    code: saved?.code,
    onMessage: hostOnMessage,
    onBack: () => {
      on.notice('');
      if (!room) return;
      room.broadcast({ t: 'who' }); // everyone says hello again and gets the current view
    },
    onLost: () => on.notice('Connection lost. Reconnecting…'),
  });
  role = 'host';
  room = opened;
  myName = name;
  conns = new Map();
  state = saved ? saved.state : G.newState();
  G.join(state, token, name, avatar);
  if (saved) state.players.forEach((p) => (p.away = p.token !== token));
  commit();
  room.broadcast({ t: 'who' });
}

function hostOnMessage(conn, msg) {
  if (!state) return;
  if (msg.t === 'hello') {
    if (typeof msg.token !== 'string' || msg.token === token) return;
    const { player, refused } = G.join(state, msg.token, msg.name, msg.avatar);
    if (refused) return room.sendTo(conn, { t: refused });
    // The newest connection of a player counts. Forget older ones.
    for (const [c, id] of conns) if (id === player.id) conns.delete(c);
    conns.set(conn, player.id);
    return commit();
  }
  const id = conns.get(conn);
  if (!id) {
    if (msg.t !== 'bye') room.sendTo(conn, { t: 'who' });
    return;
  }
  if (msg.t === 'sync') {
    if (msg.rev !== state.rev) sendView(conn, id);
    return;
  }
  const before = JSON.stringify(state);
  if (msg.t === 'bye') {
    conns.delete(conn);
    G.leave(state, id);
  } else if (msg.t === 'avatar') G.setAvatar(state, id, msg.avatar);
  else if (msg.t === 'answers' && msg.gameNo === state.gameNo) G.submitAnswers(state, id, msg.answers);
  else if (msg.t === 'guess' && msg.gameNo === state.gameNo) G.guess(state, id, msg.index, msg.target);
  if (JSON.stringify(state) !== before) commit(); // repeats change nothing
}

// Something changed: save it, and show everyone their own view.
function commit() {
  state.rev++;
  save('hosted', { code: room.code, state });
  remember();
  for (const [conn, id] of conns) sendView(conn, id);
  on.view(G.viewFor(state, hostId()));
}

const sendView = (conn, id) => room.sendTo(conn, { t: 'view', view: G.viewFor(state, id) });
const hostId = () => state.players.find((p) => p.token === token).id;

export const hostActions = {
  setNumQuestions: (n) => act(() => G.setNumQuestions(state, n)),
  start: () =>
    act(() => {
      if (!G.canStart(state)) return;
      const used = load('used', []);
      const questions = G.pickQuestions(ourQuestions, starterQuestions, used, state.numQuestions);
      save('used', [...used.filter((q) => !questions.includes(q)), ...questions].slice(-200));
      G.start(state, questions);
    }),
  next: () => act(() => G.next(state)),
  skip: () => act(() => G.skipWaiting(state)),
  again: () => act(() => G.backToLobby(state)),
};

function act(change) {
  if (role !== 'host') return;
  change();
  commit();
}

// ---------- Guest ----------
export async function join(code, name) {
  const hello = () => room?.send({ t: 'hello', token, name, avatar });
  const opened = await joinRoom(code, {
    onMessage: guestOnMessage,
    onBack: () => {
      on.notice('');
      hello();
    },
    onLost: () => on.notice('Connection lost. Reconnecting…'),
  });
  role = 'guest';
  room = opened;
  myName = name;
  lastRev = -1;
  pending = null;
  hello();
  syncTimer = setInterval(() => {
    room.send({ t: 'sync', rev: lastRev });
    if (pending) room.send(pending.msg);
  }, SYNC_MS);
}

function sendUntilConfirmed(msg, done) {
  if (!room) return;
  pending = { msg, done };
  room.send(msg);
}

function guestOnMessage(msg) {
  if (!room) return;
  switch (msg.t) {
    case 'view':
      if (msg.view.rev <= lastRev) return;
      lastRev = msg.view.rev;
      if (pending?.done(msg.view)) pending = null;
      on.notice('');
      remember();
      on.view(msg.view);
      break;
    case 'who':
      room.send({ t: 'hello', token, name: myName, avatar });
      break;
    case 'hostaway':
      on.notice("Waiting for the host's device to come back…");
      break;
    case 'full':
      end('That game is full.');
      break;
    case 'busy':
      end('That game has already started. You can join the next one.');
      break;
    case 'closed':
      end('The host ended the game.');
      break;
  }
}

// ---------- Both ----------
export function setAvatar(value) {
  if (!cleanAvatar(value)) return;
  avatar = value;
  save('avatar', avatar);
  if (role === 'host') act(() => G.setAvatar(state, hostId(), avatar));
  else if (role === 'guest') {
    const wanted = avatar;
    sendUntilConfirmed({ t: 'avatar', avatar: wanted }, (v) => {
      const shown = v.players.find((p) => p.id === v.me)?.avatar;
      return shown === wanted || shown === undefined; // undefined: the host runs an older version
    });
  }
}

export function submitAnswers(gameNo, answers) {
  if (role === 'host') act(() => G.submitAnswers(state, hostId(), answers));
  else {
    sendUntilConfirmed(
      { t: 'answers', gameNo, answers },
      (v) => v.gameNo !== gameNo || v.phase !== 'answer' || v.players.find((p) => p.id === v.me)?.done
    );
  }
}

export function guess(gameNo, index, target) {
  if (role === 'host') act(() => G.guess(state, hostId(), index, target));
  else {
    sendUntilConfirmed(
      { t: 'guess', gameNo, index, target },
      (v) => v.gameNo !== gameNo || v.phase !== 'guess' || v.card.index !== index || v.card.myGuess === target
    );
  }
}

export function leave() {
  if (role === 'host') room.broadcast({ t: 'closed' });
  end('');
}

function end(text) {
  clearInterval(syncTimer);
  pending = null;
  room?.close();
  if (role === 'host') save('hosted', null);
  save('last', null);
  role = room = state = null;
  conns = new Map();
  on.notice('');
  on.ended(text);
}
