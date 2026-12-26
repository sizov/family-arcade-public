// Networking: small messages relayed through a free public MQTT server over secure WebSockets.
// Adapted from Reaction Lights. The difference: a lost connection does not end the game. The MQTT
// library keeps reconnecting, and we report it so the game can catch up.
//
//   whosaid/v1/<CODE>/host      guests → host
//   whosaid/v1/<CODE>/all       host → all guests
//   whosaid/v1/<CODE>/to/<id>   host → one guest
//
// Public servers are shared: someone who knows the game code could read the messages. Use nicknames.

// Tested on 2026-12-25 with short bursts: HiveMQ delivered everything, EMQX dropped about half without
// any error. So HiveMQ goes first, and session.js never assumes that a message arrived.
const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const TOPIC_ROOT = 'whosaid/v1';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L confusion
const CODE_LENGTH = 4;
const CONNECT_TIMEOUT_MS = 8000;
const JOIN_TIMEOUT_MS = 8000;
const KNOCK_EVERY_MS = 1500; // keep knocking, a message can get lost
const KEEPALIVE_SEC = 10; // a vanished device is noticed after ~1.5x this

// The code also says which server the host is on, so it stays 4 characters.
function brokerIndexOf(code) {
  let sum = 0;
  for (const ch of code) sum += ch.charCodeAt(0);
  return sum % BROKERS.length;
}

function codeForBroker(index) {
  for (;;) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (brokerIndexOf(code) === index) return code;
  }
}

export function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeCode(text) {
  return String(text).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

const topics = (code) => {
  const base = `${TOPIC_ROOT}/${code}`;
  return { host: `${base}/host`, all: `${base}/all`, to: (id) => `${base}/to/${id}` };
};

function connect(url, will) {
  return new Promise((resolve, reject) => {
    if (!window.mqtt) return reject(new Error('The online part could not load. Check the internet connection.'));
    const client = window.mqtt.connect(url, {
      clientId: 'ws_' + randomId().slice(0, 16),
      keepalive: KEEPALIVE_SEC,
      clean: true,
      reconnectPeriod: 2000,
      connectTimeout: CONNECT_TIMEOUT_MS,
      will: { topic: will.topic, payload: JSON.stringify(will.payload), qos: 1, retain: false },
    });
    const timer = setTimeout(() => {
      client.end(true);
      reject(new Error('Could not reach the online server.'));
    }, CONNECT_TIMEOUT_MS);
    client.once('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.on('error', () => {}); // handled by the timeout and reconnecting
  });
}

const send = (client, topic, payload) => client.publish(topic, JSON.stringify(payload), { qos: 1 });

function parse(buf) {
  try {
    return JSON.parse(buf.toString());
  } catch {
    return null;
  }
}

// Phones drop the connection while locked. When the screen comes back, reconnect right away.
function watchConnection(client, { onBack, onLost }) {
  client.on('connect', () => onBack());
  client.on('close', () => onLost());
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    if (client.connected) onBack();
    else client.reconnect();
  };
  document.addEventListener('visibilitychange', wake);
  return () => document.removeEventListener('visibilitychange', wake);
}

// Host a room. Pass `code` to reopen an earlier room.
// handlers: onMessage(conn, msg), onBack(), onLost()
export async function hostRoom({ code: oldCode, onMessage, onBack, onLost }) {
  const tries = oldCode ? [brokerIndexOf(oldCode)] : BROKERS.map((_, i) => i);
  let lastErr;
  for (const i of tries) {
    const code = oldCode || codeForBroker(i);
    const t = topics(code);
    let client;
    try {
      client = await connect(BROKERS[i], { topic: t.all, payload: { msg: { t: 'hostaway' } } });
    } catch (err) {
      lastErr = err;
      continue;
    }
    client.on('message', (_topic, buf) => {
      const env = parse(buf);
      if (!env || typeof env.from !== 'string' || !env.msg) return;
      if (env.msg.t === 'knock') send(client, t.to(env.from), { msg: { t: 'here' } });
      else onMessage(env.from, env.msg);
    });
    client.subscribe(t.host, { qos: 1 });
    const unwatch = watchConnection(client, { onBack, onLost });
    return {
      code,
      sendTo: (conn, msg) => send(client, t.to(conn), { msg }),
      broadcast: (msg) => send(client, t.all, { msg }),
      close() {
        unwatch();
        setTimeout(() => client.end(), 300); // let the last message go out first
      },
    };
  }
  throw lastErr || new Error('Could not create a game.');
}

// Join a room. handlers: onMessage(msg), onBack(), onLost()
export async function joinRoom(code, { onMessage, onBack, onLost }) {
  const t = topics(code);
  const id = randomId();
  const client = await connect(BROKERS[brokerIndexOf(code)], {
    topic: t.host,
    payload: { from: id, msg: { t: 'bye' } },
  });
  return new Promise((resolve, reject) => {
    let joined = false;
    let unwatch = () => {};
    let knocking = 0;
    const timer = setTimeout(() => {
      clearInterval(knocking);
      client.end(true);
      reject(new Error(`No game found with code ${code}. Check the code, and that the host's screen is on.`));
    }, JOIN_TIMEOUT_MS);
    const room = {
      code,
      send: (msg) => send(client, t.host, { from: id, msg }),
      close() {
        unwatch();
        room.send({ t: 'bye' });
        setTimeout(() => client.end(), 300);
      },
    };
    client.on('message', (_topic, buf) => {
      const env = parse(buf);
      if (!env || !env.msg) return;
      if (joined) return onMessage(env.msg);
      if (env.msg.t === 'here') {
        joined = true;
        clearTimeout(timer);
        clearInterval(knocking);
        unwatch = watchConnection(client, { onBack, onLost });
        resolve(room);
      }
    });
    client.subscribe([t.all, t.to(id)], { qos: 1 }, () => {
      if (joined) return;
      room.send({ t: 'knock' });
      knocking = setInterval(() => room.send({ t: 'knock' }), KNOCK_EVERY_MS);
    });
  });
}
