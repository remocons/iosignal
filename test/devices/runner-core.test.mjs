// devices/runner/core.js: the runner without its host, used by device-runner.js (Node) and by pages.
// A device runs on a real server, is found by DeviceScanner, answers commands and '?', and its signalE2E packet
// is the SIGNAL_E2E message the server forwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { checkDefinition, describeDefinition, runDevice, signalE2EPacket, uiBroker } from '../../devices/runner/core.js';
import { DeviceScanner } from '../../devices/shared/discovery.js';

test('uiBroker(): $ui leaves out a broker other clients cannot reach', () => {
  for (const url of ['ws://127.0.0.1:7777', 'ws://localhost:7777/ws', 'ws://[::1]:19080/ws', 'cong://127.0.0.1:55488', 'ws://0.0.0.0:7777', null, '', 'not a url']) {
    assert.equal(uiBroker(url), undefined, String(url));
  }
  for (const url of ['ws://192.168.0.7:7777', 'wss://io.iosignal.net/ws', 'cong://10.0.0.5:55488']) assert.equal(uiBroker(url), url);
});

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const api = await import(pkg.private ? '../../index.js' : 'iosignal');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, ms = 3000) => { for (let t = 0; t < ms && !check(); t += 20) await wait(20); return check(); };

test('checkDefinition and describeDefinition', () => {
  assert.deepEqual(checkDefinition({ name: 'a' }), []);
  assert.match(checkDefinition({}).join(), /name is required/);
  assert.match(checkDefinition({ name: 'a', channel: '#lab' }).join(), /group/);
  assert.match(checkDefinition({ name: 'a', auth: 'toolongid1.key' }).join(), /auth/);
  assert.match(checkDefinition({ name: 'a', onTick: 1 }).join(), /onTick must be a function/);
  assert.deepEqual(describeDefinition({ name: 'a', auth: { local: 'dev1.secret' } }).authId, { local: 'dev1', global: null });
  assert.ok(!JSON.stringify(describeDefinition({ name: 'a', auth: 'dev1.secret' })).includes('secret'));
});

test('signalE2EPacket is the SIGNAL_E2E message: [0xD2][tag length][tag][2][sealed]', () => {
  const packet = signalE2EPacket('@image', Uint8Array.of(9, 8, 7));
  assert.deepEqual([...packet], [0xd2, 6, ...Buffer.from('@image'), 2, 9, 8, 7]);
  const { MBP, IOMsg, PAYLOAD_TYPE } = api;
  const tag = Buffer.from('@image');
  const reference = MBP.pack(MBP.MB('#MsgType', '8', IOMsg.SIGNAL_E2E), MBP.MB('#tagLen', '8', tag.length),
    MBP.MB('#tag', tag), MBP.MB('#payloadType', '8', PAYLOAD_TYPE.BINARY), MBP.MB('#payload', Buffer.from([9, 8, 7])));
  assert.deepEqual([...packet], [...reference]);
});

test('a device runs, is found, answers commands and ?, and stops', async t => {
  const http = createServer();
  const server = new api.Server({ httpServer: http });
  http.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('ready', resolve));
  const url = `ws://127.0.0.1:${http.address().port}`;
  const handled = [];
  const metas = [];
  const sent = [];
  const definition = {
    name: '시험 조명:실험실', type: 'light.1', state: { on: '0' },
    onCommand(command, device) { if (command === 'blink') { device.state.on = '1'; return true; } },
  };
  const io = new api.IO(url);
  const running = runDevice(definition, io, {
    handled: info => handled.push(info), meta: m => metas.push(m), signal: (dir, tag, value) => sent.push([dir, tag, value]),
    brokerUrl: () => url,
  });
  const app = new api.IO(url);
  t.after(async () => { app.destroy(); await running.stop(); await new Promise(resolve => server.close(resolve)); http.closeAllConnections?.(); http.close(); });
  await new Promise(resolve => app.once('ready', resolve));
  const scanner = new DeviceScanner(app, {});
  let found;
  assert.ok(await until(() => (found = scanner.devices.get(io.cid)) && found.name && found.state), 'found by DeviceScanner');
  assert.equal(found.name, '시험 조명');
  assert.equal(found.type, 'light.1');
  assert.ok(sent.some(([dir, tag, value]) => dir === 'out' && tag === `${io.cid}@$ui` && !value.includes('broker=')), '$ui without a loopback broker');

  scanner.command(io.cid, 'on');
  assert.ok(await until(() => found.state === 'on=1'), 'standard handling');
  scanner.command(io.cid, 'blink');
  await until(() => handled.length === 2);
  assert.deepEqual(handled.map(h => [h.command, h.by]), [['on', 'applyCommand'], ['blink', 'onCommand']]);
  const before = found.state;
  scanner.command(io.cid, '?');
  await until(() => handled.length === 3);
  await wait(100);
  assert.equal(found.unanswered, false);
  assert.equal(found.state, before);
  assert.equal(metas.at(-1).broker, url);
  scanner.dispose();
});

test('command(): the host hands a command over itself, also before the client is connected', async () => {
  const metas = []
  const handled = []
  // A client that never connects: the state still changes and meta reports it.
  const io = new api.IO()
  const running = runDevice({ name: '호스트:시험', type: 'light.1', state: { on: '0' } }, io, { meta: m => metas.push(m), handled: h => handled.push(h) })
  await running.command('on')
  assert.equal(running.device.state.on, '1')
  assert.deepEqual(handled.map(h => [h.command, h.by]), [['on', 'applyCommand']])
  assert.equal(metas.at(-1).state.on, '1')
  await running.stop()
})

test('device.set(): a key set to undefined or null is removed', async () => {
  const io = new api.IO()
  const running = runDevice({ name: '압축:시험', type: 'iris.2', state: { on: '1', h: '30', h1: '10', b1: '5' } }, io, {})
  running.device.set({ h: '40', h1: undefined, b1: null })
  assert.deepEqual(running.device.state, { on: '1', h: '40' })
  await running.stop()
})

// ---- The runner files: they parse, import only files of devices/ and the host client, and name no private
// repository or path. (The example devices are not part of the public package and are checked elsewhere.)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const runnerDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'devices', 'runner');

test('the runner parses and imports only files of devices/ and the host client', () => {
  for (const file of fs.readdirSync(runnerDir).sort()) {
    execFileSync(process.execPath, ['--check', path.join(runnerDir, file)]);
    const text = fs.readFileSync(path.join(runnerDir, file), 'utf8');
    for (const [, spec] of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      assert.ok(spec.startsWith('.') || spec.startsWith('node:') || spec.startsWith('iosignal'), `${file}: ${spec}`);
      assert.doesNotMatch(spec, /\/private\//, `${file} imports the private folder`);
    }
  }
});

test('the runner names no private repository or path', () => {
  const pattern = new RegExp(['_iosig' + 'nal', 'agent-' + 'work', 'remocon' + '_kr', 'mon_' + 'remocon', '/Us' + 'ers/'].join('|'));
  for (const file of fs.readdirSync(runnerDir)) assert.doesNotMatch(fs.readFileSync(path.join(runnerDir, file), 'utf8'), pattern, file);
});

test('events: true announces e=1 and device.event() numbers each event, wrapping after 255', async t => {
  const http = createServer();
  const server = new api.Server({ httpServer: http });
  http.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('ready', resolve));
  const url = `ws://127.0.0.1:${http.address().port}`;
  assert.deepEqual(checkDefinition({ name: 'a', type: 'switch2.1', events: true }), []);
  assert.match(checkDefinition({ name: 'a', ui: 'on,off', events: true }).join(), /events need/);
  assert.match(checkDefinition({ name: 'a', type: 'switch2.1', channel: '#lab', events: true }).join(), /group/);
  assert.match(checkDefinition({ name: 'a', type: 'switch2.1', events: 1 }).join(), /events must be/);
  assert.equal(describeDefinition({ name: 'a', type: 'switch2.1', events: true }).events, true);

  const io = new api.IO(url);
  const running = runDevice({ name: '버튼', type: 'switch2.1', state: { s1: '0', s2: '0' }, events: true }, io);
  const quietIo = new api.IO(url);
  const quiet = runDevice({ name: '조명', type: 'light.1', state: { on: '0' } }, quietIo);
  const app = new api.IO(url);
  const events = [];
  const scanner = new DeviceScanner(app, { events: true, onEvent: (device, event) => events.push(`${event.name}=${event.value};${event.n};${event.missed}`) });
  t.after(async () => {
    scanner.dispose(); app.destroy();
    await running.stop(); await quiet.stop();
    await new Promise(resolve => server.close(resolve)); http.close();
  });
  assert.equal(running.device.event('press', 'b1'), false, 'not sent before ready');
  assert.ok(await until(() => scanner.list().length === 2 && app.channels.has(io.cid + '@event')));
  const device = scanner.devices.get(io.cid);
  assert.equal(device.uiText, 't=switch2.1;e=1');
  assert.equal(scanner.devices.get(quietIo.cid).uiText, 't=light.1');
  await wait(30);

  assert.equal(running.device.event('press', 'b1'), true);
  assert.equal(running.device.event('motion'), true);
  assert.equal(running.device.event('Bad', 'x'), false, 'a bad name is not sent and takes no number');
  assert.equal(quiet.device.event('press'), false, 'a definition without events sends none');
  for (let i = 2; i < 257; i++) running.device.event('tick', i);
  assert.ok(await until(() => events.length === 257));
  assert.deepEqual(events.slice(0, 3), ['press=b1;0;0', 'motion=;1;0', 'tick=2;2;0']);
  assert.deepEqual(events.slice(-2), ['tick=255;255;0', 'tick=256;0;0']);
  assert.equal(device.state, 's1=0;s2=0');
});
