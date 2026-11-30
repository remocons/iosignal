// devices/device.js, the public API for making a device: runDevice and checkDefinition only. A device made with it
// on a real server is found by DeviceScanner, answers commands (standard handling and onCommand) and '?', and stops.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
const { Server, IO } = await import(pkg.private ? '../../index.js' : 'iosignal');
const api = await import(pkg.private ? '../../devices/device.js' : 'iosignal/devices/device.js');
const { DeviceScanner } = await import(pkg.private ? '../../devices/shared/discovery.js' : 'iosignal/devices');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, ms = 3000) => { for (let t = 0; t < ms && !check(); t += 20) await wait(20); return check(); };

test('the public device API is runDevice and checkDefinition', () => {
  assert.deepEqual(Object.keys(api).sort(), ['checkDefinition', 'runDevice']);
  assert.deepEqual(api.checkDefinition({ name: 'a', type: 'light.1' }), []);
  assert.match(api.checkDefinition({}).join(), /name is required/);
  assert.throws(() => api.runDevice({ state: 1 }, {}), /invalid device definition/);
  assert.throws(() => api.runDevice({ name: 'a' }, {}), /iosignal client/);
});

test('a device made with runDevice is found, answers commands and ?, and stops', async (t) => {
  const server = new Server({ port: 0 });
  await once(server, 'ready');
  const url = `ws://localhost:${server.port}`;
  const app = new IO(url);
  t.after(async () => { app.destroy(); await new Promise(resolve => server.close(resolve)); });
  await once(app, 'ready');
  const scanner = new DeviceScanner(app, { id: 'app' });
  t.after(() => scanner.dispose());

  const lines = [];
  const commands = [];
  const lamp = api.runDevice({
    name: '시험 조명:거실',
    type: 'light.1',
    state: { on: '0', count: '0' },
    onCommand(command, device) {
      commands.push(command);
      if (command !== 'count') return false;
      device.set({ count: String(Number(device.state.count) + 1) });
      return true;
    },
    onReady(device) { device.log('ready', device.cid); },
  }, new IO(url), { log: (level, ...args) => lines.push(`${level} ${args.join(' ')}`) });
  assert.deepEqual(Object.keys(lamp).sort(), ['command', 'device', 'stop']);

  scanner.search();
  let found;
  assert.ok(await until(() => (found = [...scanner.devices.values()].find(d => d.name === '시험 조명')) && found.state), 'found by DeviceScanner');
  assert.equal(found.group, '거실');
  assert.equal(found.type, 'light.1');
  assert.equal(found.state, 'on=0;count=0');

  app.signal(`${found.id}@`, 'toggle');
  assert.ok(await until(() => scanner.devices.get(found.id).state === 'on=1;count=0'), 'standard handling');
  app.signal(`${found.id}@`, 'count');
  assert.ok(await until(() => scanner.devices.get(found.id).state === 'on=1;count=1'), 'onCommand');
  await lamp.command('off');
  assert.equal(lamp.device.state.on, '0', 'command() from the host');
  assert.deepEqual(commands, ['toggle', 'count', 'off']);
  assert.ok(lines.some(line => line.startsWith('log ready')), 'device.log goes to options.log');

  await lamp.stop();
  assert.ok(await until(() => !scanner.devices.has(found.id)), 'gone after stop');
});
