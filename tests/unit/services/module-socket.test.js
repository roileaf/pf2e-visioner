import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ModuleSocket } from '../../../scripts/services/ModuleSocket.js';

const CHANNEL = 'module.pf2e-visioner';
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

/** Stands in for Foundry's server: relays to everyone but the sender and names the sender itself. */
function connect(...users) {
  const clients = {};
  const online = () => users.filter((user) => clients[user.id].online);
  const activeGM = () => online().find((user) => user.isGM) ?? null;
  for (const user of users) {
    const listeners = {};
    const disconnected = [];
    const client = { user, online: true, listeners, disconnected, sent: [] };
    clients[user.id] = client;
    client.game = {
      user,
      get users() {
        const gm = activeGM();
        return {
          get: (id) => users.find((candidate) => candidate.id === id),
          activeGM: gm && { ...gm, isSelf: gm.id === user.id },
        };
      },
      socket: {
        on: (channel, listener) => { listeners[channel] = listener; },
        emit: (channel, message) => {
          client.sent.push(message);
          for (const other of online()) {
            if (other.id !== user.id) clients[other.id].listeners[channel]?.(JSON.parse(JSON.stringify(message)), user.id);
          }
        },
      },
    };
    client.socket = new ModuleSocket('pf2e-visioner', {
      game: client.game,
      onUserConnected: (callback) => disconnected.push(callback),
    });
  }
  clients.leave = (id) => {
    clients[id].online = false;
    for (const user of online()) for (const callback of clients[user.id].disconnected) callback({ id }, false);
  };
  return clients;
}

const gm = { id: 'gm', isGM: true };
const gm2 = { id: 'gm2', isGM: true };
const alice = { id: 'alice', isGM: false };
const bob = { id: 'bob', isGM: false };

describe('ModuleSocket', () => {
  let consoleError;
  let ids = 0;
  const originalFoundry = global.foundry;
  beforeAll(() => { global.foundry = { utils: { randomID: () => `request${++ids}` } }; });
  afterAll(() => { global.foundry = originalFoundry; });
  beforeEach(() => { consoleError = jest.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => consoleError.mockRestore());

  const registerOn = (at, name, handler) => {
    for (const id of ['gm', 'gm2', 'alice', 'bob']) at[id]?.socket.register(name, (...args) => handler(id, ...args));
  };

  test("a player's request runs once, on the active GM, and returns the answer", async () => {
    const at = connect(gm, gm2, alice, bob);
    const ran = [];
    registerOn(at, 'double', async (id, value) => { ran.push(id); return value * 2; });

    await expect(at.alice.socket.executeAsGM('double', 21)).resolves.toBe(42);
    expect(ran).toEqual(['gm']);
  });

  test('a GM handles their own request without the network', async () => {
    const at = connect(gm, gm2);
    registerOn(at, 'who', (id) => id);

    await expect(at.gm2.socket.executeAsGM('who')).resolves.toBe('gm2');
    expect(at.gm2.sent).toEqual([]);
  });

  test('a request fails when no GM is connected', async () => {
    const at = connect(alice);
    registerOn(at, 'who', (id) => id);
    await expect(at.alice.socket.executeAsGM('who')).rejects.toThrow(/no GM is connected/i);
  });

  test("a request fails when the GM's handler throws", async () => {
    const at = connect(gm, alice);
    registerOn(at, 'broken', () => { throw new Error('boom'); });
    await expect(at.alice.socket.executeAsGM('broken')).rejects.toThrow(/broken/);
  });

  test("a request fails when the GM's client doesn't know it", async () => {
    const at = connect(gm, alice);
    at.alice.socket.register('newer', () => {});
    await expect(at.alice.socket.executeAsGM('newer')).rejects.toThrow(/newer/);
  });

  test('a request fails when the GM it went to disconnects, even if another GM remains', async () => {
    const at = connect(gm, gm2, alice);
    registerOn(at, 'slow', () => new Promise(() => {}));
    const request = at.alice.socket.executeAsGM('slow');
    const outcome = expect(request).rejects.toThrow(/disconnected/);
    await settle();
    at.leave('gm');
    await outcome;
  });

  test('another player disconnecting leaves a request waiting', async () => {
    const at = connect(gm, alice, bob);
    let answer;
    registerOn(at, 'slow', () => new Promise((resolve) => { answer = resolve; }));
    const request = at.alice.socket.executeAsGM('slow');
    await settle();
    at.leave('bob');
    answer('done');
    await expect(request).resolves.toBe('done');
  });

  test('another player cannot answer in place of the GM', async () => {
    const at = connect(gm, alice, bob);
    let answer;
    registerOn(at, 'slow', () => new Promise((resolve) => { answer = resolve; }));
    const request = at.alice.socket.executeAsGM('slow');
    await settle();
    at.bob.game.socket.emit(CHANNEL, { id: at.alice.sent[0].id, type: 3, result: 'forged' });
    answer('real');
    await expect(request).resolves.toBe('real');
  });

  test('a message for everyone runs here and on every other client', async () => {
    const at = connect(gm, alice, bob);
    const ran = [];
    registerOn(at, 'refresh', (id, token) => ran.push(`${id}:${token}`));
    await at.alice.socket.executeForEveryone('refresh', 't1');
    expect(ran.sort()).toEqual(['alice:t1', 'bob:t1', 'gm:t1']);
  });

  test('a message for named users reaches only them', async () => {
    const at = connect(gm, alice, bob);
    const ran = [];
    registerOn(at, 'note', (id) => ran.push(id));
    await at.gm.socket.executeForUsers('note', ['bob']);
    expect(ran).toEqual(['bob']);
    await at.gm.socket.executeForUsers('note', ['gm', 'alice']);
    expect(ran.sort()).toEqual(['alice', 'bob', 'gm']);
  });

  test('a message for the other GMs skips the sender and players', async () => {
    const at = connect(gm, gm2, alice);
    const ran = [];
    registerOn(at, 'heartbeat', (id) => ran.push(id));
    await at.gm.socket.executeForOtherGMs('heartbeat');
    expect(ran).toEqual(['gm2']);
  });

  test("a handler learns the sender from the server, or that it was run by its own user", async () => {
    const at = connect(gm, alice);
    const senders = [];
    at.gm.socket.register('who', function () { senders.push(this.socketdata.userId); });
    await at.alice.socket.executeAsGM('who', { userId: 'gm' });
    await at.gm.socket.executeAsGM('who');
    expect(senders).toEqual(['alice', 'gm']);
  });

  test('messages keep the format socketlib used, so clients not yet reloaded still understand them', async () => {
    const at = connect(gm, alice);
    registerOn(at, 'ask', () => 'yes');
    await at.alice.socket.executeAsGM('ask', 1);
    await at.alice.socket.executeForEveryone('ask', 2);
    await at.alice.socket.executeForUsers('ask', ['gm'], 3);
    await at.gm.socket.executeForOtherGMs('ask', 4);
    const [request, command, targeted] = at.alice.sent;
    expect(request).toEqual({ handlerName: 'ask', args: [1], recipient: 0, id: expect.any(String), type: 1 });
    expect(command).toEqual({ handlerName: 'ask', args: [2], recipient: 2, type: 0 });
    expect(targeted).toEqual({ handlerName: 'ask', args: [3], recipient: ['gm'], type: 0 });
    expect(at.gm.sent).toEqual([
      { id: request.id, result: 'yes', type: 3 },
      { handlerName: 'ask', args: [4], recipient: 1, type: 0 },
    ]);
  });

  test('malformed messages are ignored', async () => {
    const at = connect(gm, alice);
    const ran = [];
    registerOn(at, 'note', (id) => ran.push(id));
    for (const message of [null, {}, { type: 0, handlerName: 'note', recipient: 2 }, { type: 0, handlerName: 'nope', args: [], recipient: 2 }]) {
      at.alice.game.socket.emit(CHANNEL, message);
    }
    await settle();
    expect(ran).toEqual([]);
  });
});

test('nothing shipped asks for socketlib', () => {
  const files = execSync('git ls-files --cached --others --exclude-standard scripts lang module.json README.md HANDOVER.md eslint.config.mjs', { encoding: 'utf8' }).trim().split('\n');
  const mentions = files.filter((file) => file !== 'scripts/services/ModuleSocket.js' && /socketlib/i.test(readFileSync(file, 'utf8')));
  expect(mentions).toEqual([]);
});
