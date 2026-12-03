const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '..', 'psyche.html'), 'utf8');

function createHarness() {
  const cryptoStart = source.indexOf('function _rotl(');
  const cryptoEnd = source.indexOf('/* ============================ ХРАНИЛИЩЕ', cryptoStart);
  const saveStart = source.indexOf('async function saveDB(){', cryptoEnd);
  const saveEnd = source.indexOf('\nfunction reportSaveError', saveStart);
  assert.ok(cryptoStart >= 0 && cryptoEnd > cryptoStart && saveStart > cryptoEnd && saveEnd > saveStart);

  let deriveCalls = 0;
  const subtle = new Proxy(webcrypto.subtle, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (key === 'deriveKey') {
        return (...args) => {
          deriveCalls++;
          return value.apply(target, args);
        };
      }
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
  const context = vm.createContext({
    crypto: {subtle, getRandomValues: webcrypto.getRandomValues.bind(webcrypto)},
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Array,
    JSON,
    Math,
    Date,
    setTimeout
  });
  const code = `${source.slice(cryptoStart, cryptoEnd)}
const NO_PASSWORD_KEY = 'test-key';
let db = null;
let failNextWrite = false;
const writes = [];
async function dbPut(key, bundle) {
  const data = await decryptJSON(bundle, NO_PASSWORD_KEY);
  if (failNextWrite) {
    failNextWrite = false;
    throw new Error('test write failure');
  }
  await new Promise(resolve => setTimeout(resolve, data.clients[0].code === 'first' ? 10 : 0));
  writes.push(data.clients[0].code);
}
${source.slice(saveStart, saveEnd)}`;
  vm.runInContext(code, context);

  return {
    context,
    deriveCalls: () => deriveCalls,
    writes: () => JSON.parse(vm.runInContext('JSON.stringify(writes)', context))
  };
}

test('encryption round-trips, caches keys, and saves queued snapshots in order', async () => {
  const harness = createHarness();
  const {context} = harness;
  const salt = new Uint8Array(16).fill(7);
  const encrypted = await context.encryptJSON({ok: true}, 'test', salt);
  assert.deepEqual(
    JSON.parse(JSON.stringify(await context.decryptJSON(encrypted, 'test'))),
    {ok: true}
  );
  await context.encryptJSON({ok: true}, 'test', salt);
  assert.equal(harness.deriveCalls(), 1);

  vm.runInContext("db={salt:Array.from(new Uint8Array(16).fill(9)),clients:[{code:'first'}]}", context);
  const first = context.saveDB();
  vm.runInContext("db.clients[0].code='second'", context);
  const second = context.saveDB();
  await Promise.all([first, second]);
  assert.deepEqual(harness.writes(), ['first', 'second']);
  assert.equal(harness.deriveCalls(), 2);

  vm.runInContext('failNextWrite=true', context);
  await assert.rejects(context.saveDB(), /test write failure/);
  vm.runInContext("db.clients[0].code='third'", context);
  await context.saveDB();
  assert.deepEqual(harness.writes(), ['first', 'second', 'third']);
  assert.equal(harness.deriveCalls(), 2);
});
