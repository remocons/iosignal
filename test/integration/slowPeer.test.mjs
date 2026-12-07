// serverOption.slowPeer.coalesceBytes: a subscriber with a long send queue gets the newest retained
// value of each tag instead of every value in between.
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)))
const { Server, IO } = await import(pkg.private ? '../../index.js' : 'iosignal')

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const until = async (check, label) => { for (let i = 0; i < 200; i++) { if (check()) return; await sleep(20) } throw new Error('timed out: ' + label) }

async function setup(t, options) {
  const server = new Server({ port: 0, ...options })
  await once(server, 'ready')
  const clients = []
  const connect = async () => {
    const io = new IO()
    io.autoReconnect = false
    clients.push(io)
    const ready = once(io, 'ready')
    io.open('ws://127.0.0.1:' + server.port)
    await ready
    return io
  }
  t.after(() => { for (const io of clients) io.destroy(); return new Promise(resolve => server.close(resolve)) })
  return { server, connect }
}

test('slowPeer is on by default (256 KiB), null turns it off, and its option is checked', async t => {
  const { server } = await setup(t, {})
  assert.equal(server.slowPeer.coalesceBytes, 256 * 1024)
  const off = new Server({ port: 0, slowPeer: { coalesceBytes: null } })
  await once(off, 'ready')
  assert.equal(off.slowPeer.coalesceBytes, null)
  await new Promise(resolve => off.close(resolve))
  assert.throws(() => new Server({ port: 0, slowPeer: { coalesceBytes: 0 } }))
  assert.throws(() => new Server({ port: 0, slowPeer: { coalesceBytes: -1 } }))
  assert.throws(() => new Server({ port: 0, slowPeer: { unknown: 1 } }))
})

// The send queue is given by hand here (the subscriber's Remote.queuedBytes), to make each step exact.
test('retained signals to a subscriber over the limit are held, the newest per tag, and sent in order when its queue is short', async t => {
  const { server, connect } = await setup(t, { slowPeer: { coalesceBytes: 1000 } })
  const device = await connect()
  const other = await connect()
  const app = await connect()
  const fast = await connect()
  const got = [], fastGot = []
  const state = device.cid + '@$state', name = device.cid + '@$name', otherState = other.cid + '@$state'
  for (const tag of [state, name, otherState, 'room', 'room$topic']) {
    app.listen(tag, (...args) => got.push(`${args[0]} ${args.at(-1)}`))
    fast.listen(tag, (...args) => fastGot.push(`${args[0]} ${args.at(-1)}`))
  }
  await sleep(60)
  const remote = server.manager.cid2remote.get(app.cid)
  let queued = 0
  remote.queuedBytes = () => queued

  device.signal('@$state', 'on=0')
  await until(() => got.length === 1 && fastGot.length === 1, 'not held while the queue is short')

  queued = 2000
  other.signal('@$state', 'temp=20')
  await sleep(40) // two connections: the order they reach the server in is otherwise open
  device.signal('@$state', 'on=1')
  device.signal('@$name', 'Lamp')
  device.signal('@$state', 'on=0')
  device.signal('room', 'hello')        // not a retained tag: never held
  device.signal('room$topic', 'a')
  device.signal('@$state', 'on=1;level=70')
  device.signal('room$topic', 'b')
  await until(() => fastGot.length === 9, 'the other subscriber gets every value')
  assert.deepEqual(got.slice(1), ['room hello'], 'only the plain signal was written')
  assert.equal(remote._pending.size, 4)
  assert.equal(server.manager.counters.coalesceHeld, 7)
  assert.equal(server.manager.counters.coalesceReplaced, 3)

  // Under the limit but not under half: still held, and a new value joins what is held.
  queued = 600
  device.signal('@$name', 'Lamp 2')
  await sleep(250)
  assert.equal(got.length, 2)

  queued = 400
  await until(() => got.length === 6, 'sent once under half the limit')
  assert.deepEqual(got.slice(2), [`${otherState} temp=20`, `${state} on=1;level=70`, `${name} Lamp 2`, 'room$topic b'], 'the newest of each tag, in the order first held')
  assert.equal(remote._pending.size, 0)
  assert.equal(server.manager.slowPeers.size, 0)

  // Nothing held any more: values pass at once again.
  device.signal('@$state', 'on=0')
  await until(() => got.at(-1) === `${state} on=0`, 'passes again')
  assert.equal(server.manager.counters.coalesceHeld, 8)

  // While held values wait for a queue that stays long, the flush stops as soon as it is over the limit again.
  queued = 2000
  device.signal('@$state', 'on=1')
  other.signal('@$state', 'temp=21')
  await sleep(50)
  let sends = 0
  remote.queuedBytes = () => (sends > 0 ? 5000 : 100)
  const send = remote.send_enc_mode.bind(remote)
  remote.send_enc_mode = message => { sends++; return send(message) }
  await until(() => sends === 1, 'one sent')
  await sleep(250)
  assert.equal(sends, 1, 'the rest waits')
  assert.equal(remote._pending.size, 1)
  remote.queuedBytes = () => 0
  await until(() => sends === 2, 'the rest')

  // A closed connection leaves nothing behind.
  remote.queuedBytes = () => 2000
  device.signal('@$state', 'on=0')
  await until(() => server.manager.slowPeers.size === 1, 'held')
  app.destroy()
  await until(() => server.manager.slowPeers.size === 0, 'forgotten on close')
})

test('with coalesceBytes null nothing is held', async t => {
  const { server, connect } = await setup(t, { slowPeer: { coalesceBytes: null } })
  const device = await connect()
  const app = await connect()
  const got = []
  app.listen(device.cid + '@$state', (...args) => got.push(args.at(-1)))
  await sleep(60)
  server.manager.cid2remote.get(app.cid).queuedBytes = () => 10 ** 9
  for (let i = 0; i < 5; i++) device.signal('@$state', 'n=' + i)
  await until(() => got.length === 5, 'all five')
  assert.equal(server.manager.counters.coalesceHeld, 0)
})

// A real backlog: the subscriber stops reading its socket while a device publishes large states.
test('a subscriber that stops reading gets the last state when it reads again, and is not closed', { timeout: 30000 }, async t => {
  const { server, connect } = await setup(t, { slowPeer: { coalesceBytes: 64 * 1024 }, maxBufferedBytes: 8 * 1024 * 1024 })
  const device = await connect()
  const app = await connect()
  const got = []
  app.listen(device.cid + '@$state', (...args) => got.push(args.at(-1)))
  await sleep(60)
  const filler = 'x'.repeat(30000)
  app.socket._socket.pause()
  const total = 400 // 12 MB in all: over maxBufferedBytes without coalescing
  for (let i = 0; i < total; i++) {
    device.signal('@$state', `n=${i};pad=${filler}`)
    if (i % 20 === 19) await sleep(5)
  }
  await until(() => server.manager.counters.coalesceReplaced > 0, 'held and replaced')
  await sleep(200)
  const remote = server.manager.cid2remote.get(app.cid)
  assert.ok(remote && !remote._closing, 'still connected')
  assert.equal(server.manager.counters.slowPeerClosed, 0)
  assert.ok(remote.txQueuePeakBytes < 4 * 1024 * 1024, `queue peak ${remote.txQueuePeakBytes}`)
  app.socket._socket.resume()
  await until(() => got.at(-1)?.startsWith(`n=${total - 1};`), 'the last state arrives')
  assert.ok(got.length < total, `received ${got.length} of ${total}`)
  const numbers = got.map(text => Number(text.slice(2, text.indexOf(';'))))
  assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b), 'in order')
})
