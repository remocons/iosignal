// Anonymous CIDs made from the address (server option anonymousCid) and resuming one after a reconnect.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const variants = [[pkg.private ? 'source' : 'esm', await import(pkg.private ? '../../index.js' : 'iosignal')]];
if (!pkg.private) variants.push(['cjs', createRequire(import.meta.url)('iosignal')]);
const { scramble, unscramble, addressBytes, addressCid, readAddressCid, cidOfBytes, bytesOfCid, AnonymousCid } =
  await import('../../src/server/AnonymousCid.js');
const vectors = JSON.parse(readFileSync(new URL('../fixtures/anonymous-cid-vectors.json', import.meta.url)));

const SECRET = 'test-secret-0123456789';
const tick = () => new Promise(resolve => queueMicrotask(resolve));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function event(emitter, name, ms = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { emitter.removeListener(name, done); reject(new Error(`Timed out waiting for ${name}`)); }, ms);
    function done(...args) { clearTimeout(timer); resolve(args); }
    emitter.once(name, done);
  });
}

async function fixture(t, api, options = {}, authManager) {
  const http = createServer();
  const server = new api.Server({ httpServer: http, ...options }, authManager);
  const clients = [];
  const errors = [];
  t.after(async () => {
    for (const client of clients) { const socket = client.socket; client.stop(); socket?.terminate?.(); }
    for (const peer of server.wss.clients) peer.terminate();
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => http.close(resolve));
  });
  const ready = event(server, 'ready');
  http.listen(0, '127.0.0.1');
  await ready;
  const url = `ws://127.0.0.1:${http.address().port}`;
  function client(setup) {
    const io = new api.IO();
    clients.push(io);
    io.on('error', error => errors.push(error));
    setup?.(io);
    return io;
  }
  async function connect(setup) {
    const io = client(setup);
    const ready = event(io, 'ready');
    io.open(url);
    await ready;
    return io;
  }
  // The connection drops (not a close by the app) and the client connects again by itself.
  async function reconnect(io) {
    const closed = event(io, 'close');
    const ready = event(io, 'ready', 8000);
    io.socket.terminate();
    await closed;
    io.open(url); // at once, instead of waiting for the reconnect timer
    await ready;
  }
  return { server, url, client, connect, reconnect, errors, cids: () => server.manager.anonymousCids };
}

const address = { anonymousCid: { mode: 'address', secret: SECRET } };
const resume = { anonymousCid: { mode: 'address', secret: SECRET, resume: true } };

test('scramble: the shared test values, both ways', () => {
  const secret = Buffer.from(vectors.secret, 'utf8');
  for (const v of vectors.cases) {
    const [a, b, c, d] = v.ip.split('.').map(Number);
    const plain = addressBytes([a, b, c, d], v.index);
    assert.equal(scramble(secret, plain).toString('hex'), v.scrambled, `${v.ip} ${v.index}`);
    assert.equal(unscramble(secret, Buffer.from(v.scrambled, 'hex')).toString('hex'), plain.toString('hex'));
    assert.equal(addressCid(secret, [a, b, c, d], v.index), v.cid);
    assert.deepEqual(readAddressCid(secret, v.cid), { ip: v.ip, index: v.index });
  }
});

test('scramble: a permutation; CID text form', () => {
  const secret = Buffer.from(SECRET);
  const seen = new Set();
  for (let index = 0; index < 2000; index++) {
    for (const ip of [[10, 0, 0, 1], [10, 0, 0, 2], [203, 0, 113, 7]]) {
      const cid = addressCid(secret, ip, index);
      assert.match(cid, /^\?[0-9a-hjkmnp-tv-z]{9}$/);
      assert.ok(!seen.has(cid));
      seen.add(cid);
    }
  }
  assert.notEqual(addressCid(secret, [10, 0, 0, 1], 0), addressCid(Buffer.from(SECRET + 'x'), [10, 0, 0, 1], 0));
  assert.equal(cidOfBytes(Buffer.alloc(6)), '?000000000');
  const last = [0x1f, 255, 255, 255, 255, 255];
  assert.equal(cidOfBytes(Buffer.from(last)), '?zzzzzzzzz');
  assert.deepEqual([...bytesOfCid('?zzzzzzzzz')], last);
  assert.equal(cidOfBytes(Buffer.from([0x20, 0, 0, 0, 0, 0])), null); // over 45 bits
  for (const bad of ['?abcd', '?0000000000', '?00000000i', 'x000000000', null]) assert.equal(bytesOfCid(bad), null);
});

test('issue: the index goes up per address, skips what is taken and wraps', () => {
  const manager = { cid2remote: new Map(), channel_map: new Map(), CID_PREFIX: 'CID:' };
  const cids = new AnonymousCid(manager, { mode: 'address', secret: SECRET, resume: false, graceMs: 1000, maxReservedPerAddress: null });
  const secret = Buffer.from(SECRET);
  const remote = { ip: '10.0.0.1' };
  assert.equal(cids.issue(remote), addressCid(secret, [10, 0, 0, 1], 0));
  assert.equal(cids.issue(remote), addressCid(secret, [10, 0, 0, 1], 1));
  assert.equal(cids.issue({ ip: '10.0.0.2' }), addressCid(secret, [10, 0, 0, 2], 0));
  manager.cid2remote.set(addressCid(secret, [10, 0, 0, 1], 2), {});            // online
  cids.reservations.set(addressCid(secret, [10, 0, 0, 1], 3), { tags: new Set() }); // reserved
  assert.equal(cids.issue(remote), addressCid(secret, [10, 0, 0, 1], 4));
  cids.nextIndex.set('10.0.0.1', 8191);
  assert.equal(cids.issue(remote), addressCid(secret, [10, 0, 0, 1], 8191));
  assert.equal(cids.issue(remote), addressCid(secret, [10, 0, 0, 1], 0));
  // Not IPv4: the caller issues a random CID.
  assert.equal(cids.issue({ ip: '::1' }), null);
  assert.equal(cids.issue({ ip: '300.1.1.1' }), null);
  // Every index taken: null.
  for (let i = 0; i < 8192; i++) manager.cid2remote.set(addressCid(secret, [10, 0, 0, 9], i), {});
  assert.equal(cids.issue({ ip: '10.0.0.9' }), null);
});

for (const [format, api] of variants) {
  test(`${format}: options are checked; the default is the random CID`, async t => {
    assert.throws(() => new api.Server({ port: 0, anonymousCid: { mode: 'address' } }), /anonymousCid.secret is required/);
    assert.throws(() => new api.Server({ port: 0, anonymousCid: { mode: 'address', secret: 'short' } }), /16 bytes or more/);
    assert.throws(() => new api.Server({ port: 0, anonymousCid: { mode: 'x' } }), /must be 'random' or 'address'/);
    assert.throws(() => new api.Server({ port: 0, anonymousCid: { resume: true } }), /resume needs anonymousCid.mode 'address'/);
    assert.throws(() => new api.Server({ port: 0, anonymousCid: { nope: 1 } }), /unknown option anonymousCid.nope/);
    assert.deepEqual(api.serverOption.anonymousCid, { mode: 'random', secret: null, resume: false, graceMs: 3600000, maxReservedPerAddress: null });
    const { server, connect } = await fixture(t, api);
    const io = await connect();
    assert.match(io.cid, /^\?[0-9a-z]{4}$/);
    assert.equal(server.manager.anonymousCids, null);
    assert.equal(io.can('RESUME'), false);
    assert.equal(io.resumed, false);
  });

  test(`${format}: address mode gives 10-character CIDs by address and index; no key without resume`, async t => {
    const { server, connect, reconnect } = await fixture(t, api, address);
    const a = await connect(), b = await connect();
    assert.equal(a.cid, addressCid(Buffer.from(SECRET), [127, 0, 0, 1], 0));
    assert.equal(b.cid, addressCid(Buffer.from(SECRET), [127, 0, 0, 1], 1));
    assert.deepEqual(readAddressCid(Buffer.from(SECRET), b.cid), { ip: '127.0.0.1', index: 1 });
    assert.equal(a.can('RESUME'), false);
    assert.equal(a._resume, null);
    // Messages go by the long CID as before.
    const got = event(b, '@');
    a.signal(b.cid + '@', 'hi');
    assert.equal((await got).at(-1), 'hi');
    const before = a.cid;
    await reconnect(a);
    assert.notEqual(a.cid, before);
    assert.equal(a.resumed, false);
    assert.equal(server.manager.anonymousCids.reservations.size, 0);
  });

  test(`${format}: a reconnecting client takes its CID back, and subscribers of its tags stay`, async t => {
    const { server, connect, reconnect, cids } = await fixture(t, api, resume);
    const device = await connect(), app = await connect();
    assert.equal(device.can('RESUME'), true);
    await sleep(30);
    const cid = device.cid;
    assert.equal(cids().reservations.size, 2);
    assert.equal(device.resumed, false);

    const states = [];
    app.listen(cid + '@$state', (...args) => states.push(args.at(-1)));
    await sleep(30);
    device.signal('@$state', 'on=0');
    await event(app, cid + '@$state');

    const sayState = () => device.signal('@$state', 'on=1');
    device.on('ready', sayState);
    await reconnect(device);
    assert.equal(device.cid, cid);
    assert.equal(device.resumed, true);
    await event(app, cid + '@$state');
    assert.deepEqual(states, ['on=0', 'close', 'on=1']);

    // On the server: anonymous for limits and membership, authorized for Boho only.
    const remote = server.manager.cid2remote.get(cid);
    assert.equal(remote.resumed, true);
    assert.equal(remote.isAnonymous, true);
    assert.equal(remote.isMember, false);
    assert.equal(remote.role, 'anonymous');
    assert.equal(remote.boho.isAuthorized, true);
    assert.equal(cids().counters.resumed, 1);
    assert.equal(cids().reservations.get(cid).remote, remote);
    assert.equal(server.metrics?.authenticated ?? 0, 0);

    // Direct messages reach the resumed connection, and a second resume works too.
    const direct = event(device, '@');
    assert.equal(await app.deliver(cid + '@', '?'), 1);
    assert.equal((await direct).at(-1), '?');
    await reconnect(device);
    assert.equal(device.cid, cid);
    assert.equal(device.resumed, true);
    await event(app, cid + '@$state');
    assert.deepEqual(states, ['on=0', 'close', 'on=1', 'close', 'on=1']);
  });

  test(`${format}: resume fails quietly: unknown to the server, another address, a wrong key, expired`, async t => {
    const auth = new api.BohoAuth(new api.StringKeyProvider('tester.fixture-key.fixture-client'));
    const { server, connect, reconnect, cids } = await fixture(t, api, resume, auth);
    const states = [];
    const watch = io => io.on('change', state => states.push(state));

    // The server forgot (a restart).
    const a = await connect(watch);
    await sleep(30);
    let cid = a.cid;
    cids().drop(cid);
    server.manager.cid2remote.set(cid, server.manager.cid2remote.get(cid)); // still online, as before
    await reconnect(a);
    assert.notEqual(a.cid, cid);
    assert.equal(a.resumed, false);
    assert.ok(!states.includes('auth_fail') && !states.includes('auth_req') && !states.includes('auth_res'), states.join());

    // Another address.
    await sleep(30);
    cid = a.cid;
    cids().reservations.get(cid).ip = '10.9.9.9';
    await reconnect(a);
    assert.notEqual(a.cid, cid);

    // A wrong key.
    await sleep(30);
    cid = a.cid;
    a._resume.key = 'A'.repeat(22);
    await reconnect(a);
    assert.notEqual(a.cid, cid);
    assert.equal(a.resumed, false);

    // Expired while away.
    await sleep(30);
    cid = a.cid;
    const closed = event(a, 'close');
    a.autoReconnect = false;
    a.socket.terminate();
    await closed;
    await sleep(50);
    assert.ok(cids().reservations.get(cid).expiresAt > 0);
    cids().sweep(performance.now() + 3600001);
    assert.equal(cids().reservations.has(cid), false);
    const ready = event(a, 'ready');
    a.open();
    await ready;
    assert.notEqual(a.cid, cid);

    assert.equal(cids().counters.resumed, 0);
    assert.equal(cids().counters.resumeFailed, 4);
    // Never a failed login: nothing counted against the address.
    assert.equal(auth.addressBlocked('127.0.0.1'), false);
    assert.equal(server.manager.counters.authFailed ?? 0, 0);
    assert.ok(!states.includes('auth_fail'), states.join());
  });

  test(`${format}: a resume while the old connection is still open replaces it and keeps the subscribers`, async t => {
    const { server, url, connect, client, cids } = await fixture(t, api, { ...resume, presence: { enabled: true } });
    const device = await connect(io => io.listen('room', () => {})), app = await connect();
    const who = [];
    app.listen('room$who', (tag, text) => who.push(text));
    await sleep(30);
    const cid = device.cid;
    const states = [];
    app.listen(cid + '@$state', (...args) => states.push(args.at(-1)));
    await sleep(30);
    device.signal('@$state', 'on=0');
    await event(app, cid + '@$state');
    const old = server.manager.cid2remote.get(cid);

    // A second client with the same resume ID and key (the first one's connection is half open).
    device.autoReconnect = false;
    const again = client(io => { io._resume = { ...device._resume }; io.listen('room', () => {}); });
    const ready = event(again, 'ready');
    const oldClosed = event(device, 'close');
    again.open(url);
    await ready;
    await oldClosed;
    assert.equal(again.cid, cid);
    assert.equal(again.resumed, true);
    assert.notEqual(server.manager.cid2remote.get(cid), old);
    await sleep(50);
    assert.equal(cids().reservations.get(cid).remote, server.manager.cid2remote.get(cid));
    assert.equal(cids().reservations.get(cid).expiresAt, null);
    again.signal('@$state', 'on=1');
    await event(app, cid + '@$state');
    assert.deepEqual(states, ['on=0', 'on=1']); // no 'close': the CID never went away
    assert.deepEqual(who, ['=' + cid, '-' + cid, '+' + cid]); // the old connection left the channel first
  });

  test(`${format}: the grace ends: the CID channels go and the index is free again`, async t => {
    const { server, connect, cids } = await fixture(t, api, { anonymousCid: { ...resume.anonymousCid, maxReservedPerAddress: 2 } });
    const app = await connect();
    const devices = [await connect(), await connect(), await connect()];
    await sleep(30);
    const ids = devices.map(io => io.cid);
    for (const cid of ids) app.listen(cid + '@$state', () => {});
    await sleep(30);
    for (const io of devices) io.signal('@$state', 'on=0');
    await sleep(50);
    const channel = cid => server.manager.channel_map.has(server.manager.CID_PREFIX + cid + '@$state');
    assert.deepEqual(ids.map(channel), [true, true, true]);
    for (const io of devices) {
      const closed = event(io, 'close');
      io.autoReconnect = false;
      io.socket.terminate();
      await closed;
      await sleep(30);
    }
    // Three waiting, two allowed: the oldest reservation went, with its channel.
    assert.deepEqual(ids.map(cid => cids().reservations.has(cid)), [false, true, true]);
    assert.deepEqual(ids.map(channel), [false, true, true]);
    cids().sweep(performance.now() + 3600001);
    assert.deepEqual(ids.map(channel), [false, false, false]);
    assert.equal(cids().reservations.size, 1); // the app's own
    assert.equal(cids().counters.expired, 2);
  });

  test(`${format}: graceMs 0 reserves nothing after the close`, async t => {
    const { connect, cids } = await fixture(t, api, { anonymousCid: { ...resume.anonymousCid, graceMs: 0 } });
    const io = await connect();
    await sleep(30);
    const cid = io.cid;
    assert.equal(cids().reservations.has(cid), true);
    const closed = event(io, 'close');
    io.autoReconnect = false;
    io.socket.terminate();
    await closed;
    await sleep(50);
    assert.equal(cids().reservations.size, 0);
  });

  test(`${format}: a resumed connection is not a member`, async t => {
    const auth = new api.BohoAuth(new api.StringKeyProvider('tester.fixture-key.fixture-client'));
    const { server, connect, reconnect } = await fixture(t, api, resume, auth);
    const io = await connect();
    await sleep(30);
    const cid = io.cid;
    await reconnect(io);
    assert.equal(io.resumed, true);
    // membersOnly from now on: the resumed connection is refused like any anonymous one.
    server.membersOnly = true;
    const cleared = event(io, 'change');
    io.autoReconnect = false;
    io.signal('room', 'x');
    const seen = [];
    io.on('change', state => seen.push(state));
    await cleared;
    await sleep(100);
    assert.equal(server.manager.cid2remote.has(cid), false);
  });

  test(`${format}: login() on a resumed connection logs in on a new one; '?' IDs cannot be registered`, async t => {
    const auth = new api.BohoAuth(new api.StringKeyProvider('tester.fixture-key.fixture-client'));
    const { server, connect, reconnect, cids } = await fixture(t, api, resume, auth);
    const io = await connect();
    await sleep(30);
    const cid = io.cid;
    await reconnect(io);
    assert.equal(io.resumed, true);
    const ready = event(io, 'ready');
    io.login('tester', 'fixture-key');
    await ready;
    assert.equal(io.cid, 'fixture-client');
    assert.equal(io.resumed, false);
    const remote = server.manager.cid2remote.get('fixture-client');
    assert.equal(remote.isMember, true);
    assert.equal(remote.isAnonymous, false);
    assert.equal(io._resume, null);
    assert.throws(() => new api.StringKeyProvider('?abc.key.cid'), /must not start with '\?'/);
  });

  test(`${format}: an anonymous connection that logs in gives its reservation up`, async t => {
    const auth = new api.BohoAuth(new api.StringKeyProvider('tester.fixture-key.fixture-client'));
    const { connect, cids } = await fixture(t, api, resume, auth);
    const io = await connect();
    await sleep(30);
    assert.equal(cids().reservations.size, 1);
    const ready = event(io, 'ready');
    io.login('tester', 'fixture-key');
    await ready;
    assert.equal(io.cid, 'fixture-client');
    assert.equal(cids().reservations.size, 0);
  });

  test(`${format}: a client that does not ask for RESUME gets no key, an old one a CID it can take; a second attempt is refused`, async t => {
    const { server, url, connect, cids } = await fixture(t, api, resume);
    const plain = await connect(io => { io.wantCaps = api.CAPS.SIGNAL_RESULT; });
    // CID_REQ of one byte (IOSignal Arduino before 9). Up to 5.0.0 the board takes CID_RES only when it is
    // shorter than 12 bytes: a CID of 10 characters at most.
    const old = await connect(io => { io.wantCaps = 0; });
    await sleep(30);
    assert.match(plain.cid, /^\?[0-9a-z]{9}$/);
    assert.match(old.cid, /^\?[0-9a-z]{9}$/);
    assert.equal(cids().reservations.size, 0);
    assert.equal(plain._resume, null);
    assert.equal(old._resume, null);
    // Messages reach it as before.
    const got = event(old, '@');
    plain.signal(old.cid + '@', 'on');
    assert.equal((await got).at(-1), 'on');
    // CID_REQ with the receive size only (IOSignal Arduino 9.0 to 10.4): an address CID.
    const board = await connect(io => {
      io.wantCaps = 0;
      const send = io.send.bind(io);
      io.send = (data, ...rest) => send(data.length === 1 && data[0] === 0xC1 ? Buffer.from([0xC1, 80, 0, 0, 0]) : data, ...rest);
    });
    assert.match(board.cid, /^\?[0-9a-z]{9}$/);

    // Two resume logins on one connection: the second is not even checked.
    const io = await connect();
    await sleep(30);
    const { Boho } = api;
    const raw = await connect(io2 => { io2.wantCaps = 0; });
    const fails = [];
    const original = raw.socket.onmessage;
    const answers = [];
    raw.socket.addEventListener('message', e => { const b = Buffer.from(e.data); if (b[0] === Boho.BohoMsg.AUTH_FAIL) answers.push(b[0]); });
    const req = Buffer.alloc(Boho.MetaSize.AUTH_REQ);
    req[0] = Boho.BohoMsg.AUTH_REQ; req[1] = 0x3F;
    raw.socket.send(req);
    raw.socket.send(req);
    await sleep(100);
    assert.equal(answers.length, 2);
    assert.equal(cids().counters.resumeFailed, 0); // it already had a CID: refused before any check
  });
}

// A page: sessionStorage and the pagehide/pageshow events, as much as the client uses of them.
function fakePage(t) {
  const items = new Map();
  const listeners = new Map();
  const before = { storage: Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'), add: globalThis.addEventListener, remove: globalThis.removeEventListener };
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => items.has(key) ? items.get(key) : null,
    setItem: (key, value) => { items.set(key, String(value)); },
    removeItem: key => { items.delete(key); }
  } });
  globalThis.addEventListener = (name, handler) => { listeners.set(name, [...(listeners.get(name) ?? []), handler]); };
  globalThis.removeEventListener = (name, handler) => { listeners.set(name, (listeners.get(name) ?? []).filter(h => h !== handler)); };
  t.after(() => {
    if (before.storage) Object.defineProperty(globalThis, 'sessionStorage', before.storage); else delete globalThis.sessionStorage;
    globalThis.addEventListener = before.add;
    globalThis.removeEventListener = before.remove;
  });
  return { items, fire: name => { for (const handler of listeners.get(name) ?? []) handler({}); }, count: name => (listeners.get(name) ?? []).length };
}

for (const [variant, api] of variants) {
  test(`${variant}: resume 'session' keeps the CID over a page reload, and only then`, { timeout: 15000 }, async t => {
    const page = fakePage(t);
    const { connect, url } = await fixture(t, api, resume);
    const session = io => { io.resume = 'session'; };

    const first = await connect(session);
    const cid = first.cid;
    assert.equal(first.resumed, false);
    assert.equal(page.items.size, 0, 'nothing is stored while the page lives');

    // A tab duplicated now copies an empty storage: its connection is a new one.
    const copy = await connect(session);
    assert.notEqual(copy.cid, cid);
    assert.equal(copy.resumed, false);
    copy.destroy();

    // The page goes away: the key is stored, the connection ends.
    page.fire('pagehide');
    assert.equal(page.items.size, 1);
    assert.ok([...page.items.keys()][0].endsWith(url));
    first.destroy();
    assert.equal(page.count('pagehide'), 0, 'destroy() removes the page listeners');

    // The page loads again: the same CID, and the stored key is taken out.
    const second = await connect(session);
    assert.equal(second.cid, cid);
    assert.equal(second.resumed, true);
    assert.equal(page.items.size, 0);

    // Back from the back/forward cache: what pagehide stored is removed, the page still has its key.
    page.fire('pagehide');
    assert.equal(page.items.size, 1);
    page.fire('pageshow');
    assert.equal(page.items.size, 0);

    // The default keeps nothing in storage.
    const plain = await connect();
    page.fire('pagehide');
    assert.equal(page.items.size, 1, "only the 'session' client stored its key");
    assert.equal(plain.resume, 'memory');
  });

  test(`${variant}: resume 'session' ignores a stored value that is not a key`, { timeout: 15000 }, async t => {
    const page = fakePage(t);
    const { connect, url } = await fixture(t, api, resume);
    page.items.set('iosignal.resume:' + url, '{"id":[1,2,3],"key":"short"}');
    const io = await connect(io => { io.resume = 'session'; });
    assert.equal(io.resumed, false);
    assert.equal(page.items.size, 0);
  });
}

for (const [variant, api] of variants) {
  test(`${variant}: resume 'session' with names: each connection of a page takes its own CID back`, { timeout: 15000 }, async t => {
    const page = fakePage(t);
    const { connect, server } = await fixture(t, api, resume);
    const named = name => io => { io.resume = 'session'; io.resumeName = name; };
    const a = await connect(named('a')), b = await connect(named('b'));
    const cids = [a.cid, b.cid];
    assert.notEqual(cids[0], cids[1]);
    await sleep(100); // CID_KEY comes right after CID_RES ('ready')
    page.fire('pagehide');
    assert.equal(page.items.size, 2);
    a.destroy(); b.destroy();
    const b2 = await connect(named('b')), a2 = await connect(named('a'));
    assert.deepEqual([a2.cid, b2.cid], cids);
    assert.deepEqual([a2.resumed, b2.resumed], [true, true]);

    // A page that destroys its connections before pagehide saves the key itself.
    await sleep(100);
    assert.equal(page.items.size, 0);
    assert.equal(b2.saveResume(), true);
    b2.destroy();
    page.fire('pagehide');
    assert.deepEqual([...page.items.keys()].filter(key => key.endsWith('|b')).length, 1);
    const b3 = await connect(named('b'));
    assert.equal(b3.cid, cids[1]);
    assert.equal((await connect()).saveResume(), false, "not with resume 'memory'");
    page.items.clear();

    // A resumed connection is anonymous until it signs in to an account (a service sets uid).
    const remote = server.manager.cid2remote.get(a2.cid);
    assert.equal(remote.isAnonymous, true);
    assert.equal(remote.isMember, false);
    remote.uid = 'u1';
    assert.equal(remote.isAnonymous, false);
    assert.equal(remote.isMember, false);
    remote.uid = '';
  });
}
