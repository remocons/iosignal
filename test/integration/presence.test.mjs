// Channel member lists: '<channel>$who' (server option presence) and io.presence().
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const variants = [[pkg.private ? 'source' : 'esm', await import(pkg.private ? '../../index.js' : 'iosignal')]];
if (!pkg.private) variants.push(['cjs', createRequire(import.meta.url)('iosignal')]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function event(emitter, name, ms = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { emitter.removeListener(name, done); reject(new Error(`Timed out waiting for ${name}`)); }, ms);
    function done(...args) { clearTimeout(timer); resolve(args); }
    emitter.once(name, done);
  });
}

async function fixture(t, api, options = {}, auth) {
  const http = createServer();
  const server = new api.Server({ httpServer: http, ...options }, auth);
  const clients = [];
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
  async function connect(setup) {
    const io = new api.IO();
    clients.push(io);
    io.on('error', () => {});
    setup?.(io);
    const ready = event(io, 'ready');
    io.open(url);
    await ready;
    return io;
  }
  return { server, url, connect };
}
// What a watcher of '<channel>$who' receives, as text.
const watch = (io, channel) => { const got = []; io.listen(channel + '$who', (tag, text) => got.push(text)); return got; };

for (const [format, api] of variants) {
  test(`${format}: a watcher gets the list, then who joins and leaves`, async t => {
    const { connect } = await fixture(t, api, { presence: { enabled: true } });
    assert.deepEqual(api.serverOption.presence, { enabled: false, maxList: 500 });
    const a = await connect(io => io.listen('room', () => {}));
    const b = await connect(io => io.listen('room', () => {}));
    let got;
    const w = await connect(io => { got = watch(io, 'room'); });
    await sleep(50);
    assert.deepEqual(got.map(text => text[0] + text.slice(1).split(',').sort().join()), ['=' + [a.cid, b.cid].sort().join()]);
    const c = await connect(io => io.listen('room', () => {}));
    await sleep(50);
    assert.equal(got.at(-1), '+' + c.cid);
    b.unsubscribe('room');
    await sleep(50);
    assert.equal(got.at(-1), '-' + b.cid);
    b.subscribe('room');
    b.subscribe('room'); // already there: told once
    await sleep(50);
    assert.deepEqual(got.slice(-2), ['-' + b.cid, '+' + b.cid]);
    b.unsubscribe(); // everything
    await sleep(50);
    assert.equal(got.at(-1), '-' + b.cid);
    const cid = a.cid;
    a.autoReconnect = false;
    a.socket.terminate();
    await sleep(80);
    assert.equal(got.at(-1), '-' + cid);
    assert.equal(got.length, 6);
    // The watcher is not on the channel itself, and other channels say nothing.
    const other = await connect(io => io.listen('room2', () => {}));
    await sleep(50);
    assert.equal(got.length, 6);
    // Nobody there: an empty list.
    let empty;
    await connect(io => { empty = watch(io, 'nobody'); });
    await sleep(50);
    assert.deepEqual(empty, ['=']);
  });

  test(`${format}: home channels have their own list; CID tags have none`, async t => {
    const { connect } = await fixture(t, api, { presence: { enabled: true } });
    const a = await connect(io => io.listen('#lobby', () => {}));
    let home, named, cidTag;
    const w = await connect(io => { home = watch(io, '#lobby'); named = watch(io, 'lobby'); cidTag = watch(io, a.cid + '@x'); });
    await sleep(50);
    assert.deepEqual(home, ['=' + a.cid]);
    assert.deepEqual(named, ['=']);
    assert.deepEqual(cidTag, []);
    w.subscribe(a.cid + '@x');
    await sleep(50);
    assert.deepEqual(cidTag, []);
  });

  test(`${format}: only the server writes $who`, async t => {
    const { connect } = await fixture(t, api, { presence: { enabled: true } });
    let got;
    const w = await connect(io => { got = watch(io, 'room'); });
    const a = await connect();
    await assert.rejects(a.deliver('room$who', '+?fake'), error => error.code === 'DENIED');
    a.signal('room$who', '+?fake');
    await assert.rejects(a.deliver('#room$who', '+?fake'), error => error.code === 'DENIED');
    await sleep(50);
    assert.deepEqual(got, ['=']);
    // A CID tag that happens to end with $who is an ordinary retained tag.
    const self = event(w, w.cid + '@$who');
    w.subscribe(w.cid + '@$who');
    w.signal('@$who', 'mine');
    assert.equal((await self).at(-1), 'mine');
  });

  test(`${format}: long lists come in parts; over maxList only the number`, async t => {
    const { server, connect } = await fixture(t, api, { presence: { enabled: true, maxList: 12 } });
    const members = [];
    for (let i = 0; i < 12; i++) members.push(await connect(io => { io.wantCaps = 0; io.listen('big', () => {}); }));
    // A small receive buffer: the list is split to fit it.
    let small;
    const s = await connect(io => { small = watch(io, 'big'); });
    await sleep(50);
    assert.equal(small.length, 1);
    const remote = server.manager.cid2remote.get(s.cid);
    remote.peerRxLimit = 48;
    s.subscribe('big$who'); // asking again sends the list again
    await sleep(50);
    const parts = small.slice(1);
    assert.ok(parts.length > 1, 'split');
    assert.equal(parts[0][0], '=');
    assert.ok(parts.slice(1).every(text => text[0] === '&'));
    assert.deepEqual(parts.flatMap(text => text.slice(1).split(',')).sort(), members.map(io => io.cid).sort());
    remote.peerRxLimit = null;

    const extra = await connect(io => io.listen('big', () => {}));
    await sleep(50);
    assert.equal(small.at(-1), '*13');
    let late;
    await connect(io => { late = watch(io, 'big'); });
    await sleep(50);
    assert.deepEqual(late, ['*13']);
    extra.unsubscribe('big');
    await sleep(50);
    assert.equal(small.at(-1), '-' + extra.cid);
  });

  // The old socket of a network that went silent ends long after the new connection is there.
  test(`${format}: a login that replaces a connection: '-cid' first, then '+cid'`, async t => {
    const auth = new api.BohoAuth(new api.StringKeyProvider('tester.fixture-key.board1'));
    const { connect } = await fixture(t, api, { presence: { enabled: true } }, auth);
    const board = io => { io.auth('tester', 'fixture-key'); io.listen('room', () => {}); };
    let got, room;
    const w = await connect(io => { got = watch(io, 'room'); room = io.presence('room', () => {}); });
    const a = await connect(board);
    await sleep(50);
    const old = a.socket;
    a.autoReconnect = false;
    old._socket.pause();
    await connect(board);
    await sleep(50);
    assert.deepEqual(got.slice(-3), ['+board1', '-board1', '+board1']);
    assert.equal(await w.deliver('room', 'x'), 1); // only the new connection is on the channel
    const told = got.length;
    old._socket.destroy();
    await sleep(80);
    assert.equal(got.length, told); // the end of the old socket tells nothing more
    assert.deepEqual([[...room.members], room.count], [['board1'], 1]);
  });

  test(`${format}: login() on an anonymous connection changes its CID in the list`, async t => {
    const auth = new api.BohoAuth(new api.StringKeyProvider('tester.fixture-key.board1'));
    const { connect } = await fixture(t, api, { presence: { enabled: true } }, auth);
    let got, room, own;
    await connect(io => { got = watch(io, 'room'); room = io.presence('room', () => {}); });
    // It watches the channel it is on: what it is told after the login is encrypted.
    const a = await connect(io => { io.listen('room', () => {}); own = io.presence('room', () => {}); });
    await sleep(50);
    const anonymous = a.cid;
    a.login('tester', 'fixture-key');
    await sleep(200);
    assert.equal(a.cid, 'board1');
    assert.deepEqual(got.slice(-3), ['+' + anonymous, '-' + anonymous, '+board1']);
    for (const list of [room, own]) assert.deepEqual([[...list.members], list.count], [['board1'], 1]);
    a.unsubscribe('room');
    await sleep(50);
    assert.deepEqual([got.at(-1), room.count], ['-board1', 0]);
  });

  test(`${format}: presence is off by default`, async t => {
    assert.throws(() => new api.Server({ port: 0, presence: { enabled: 1 } }), /presence.enabled must be a boolean/);
    assert.throws(() => new api.Server({ port: 0, presence: { maxList: 0 } }), /presence.maxList/);
    assert.throws(() => new api.Server({ port: 0, presence: { nope: 1 } }), /unknown option presence.nope/);
    const { connect } = await fixture(t, api);
    const a = await connect(io => io.listen('room', () => {}));
    let got;
    const w = await connect(io => { got = watch(io, 'room'); });
    await connect(io => io.listen('room', () => {}));
    await sleep(50);
    assert.deepEqual(got, []);
    // Then '$who' is an ordinary retained channel tag, as before.
    assert.equal(await a.deliver('room$who', 'free'), 1);
    await sleep(30);
    assert.deepEqual(got, ['free']);
    let late;
    await connect(io => { late = watch(io, 'room'); });
    await sleep(50);
    assert.deepEqual(late, ['free']); // the retained value
  });

  test(`${format}: io.presence() keeps the set, also over a reconnect`, async t => {
    const { connect, url } = await fixture(t, api, { presence: { enabled: true } });
    const a = await connect(io => io.listen('room', () => {}));
    const changes = [];
    let room;
    const w = await connect(io => {
      io.listen('room', () => {});
      room = io.presence('room', change => changes.push({ joined: change.joined, left: change.left, count: change.count, complete: change.complete }));
    });
    assert.equal(room.complete, false);
    await sleep(50);
    assert.deepEqual([...room.members].sort(), [a.cid, w.cid].sort());
    assert.deepEqual([room.count, room.complete], [2, true]);
    const b = await connect(io => io.listen('room', () => {}));
    await sleep(50);
    assert.deepEqual(changes.at(-1), { joined: [b.cid], left: [], count: 3, complete: true });
    const gone = b.cid;
    b.autoReconnect = false;
    b.socket.terminate();
    await sleep(80);
    assert.deepEqual(changes.at(-1), { joined: [], left: [gone], count: 2, complete: true });
    assert.equal(room.members.has(gone), false);

    // The watcher reconnects with a new CID: the list comes again.
    const old = w.cid;
    const closed = event(w, 'close'), ready = event(w, 'ready');
    w.socket.terminate();
    await closed;
    w.open(url);
    await ready;
    await sleep(50);
    assert.deepEqual([...room.members].sort(), [a.cid, w.cid].sort());
    assert.equal(room.members.has(old), w.cid === old);

    // A presence made after ready works too; stop() ends it.
    const later = w.presence('room');
    await sleep(50);
    assert.equal(later.members.size, 2);
    const count = changes.length;
    room.stop();
    await connect(io => io.listen('room', () => {}));
    await sleep(50);
    assert.equal(changes.length, count);
    assert.equal(later.members.size, 3);
    assert.throws(() => w.presence(a.cid + '@x'), /channel name/);
  });

  test(`${format}: io.presence() with only a number`, async t => {
    const { connect } = await fixture(t, api, { presence: { enabled: true, maxList: 2 } });
    for (let i = 0; i < 3; i++) await connect(io => io.listen('room', () => {}));
    let room;
    await connect(io => { room = io.presence('room'); });
    await sleep(50);
    assert.deepEqual([room.members.size, room.count, room.complete], [0, 3, false]);
    await connect(io => io.listen('room', () => {}));
    await sleep(50);
    assert.deepEqual([room.members.size, room.count, room.complete], [0, 4, false]);
  });
}
