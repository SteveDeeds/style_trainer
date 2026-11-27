import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTrophies, initialMasteryState, leafKey, recordAdvancementToMastery, recordLoopToMastery, registerStyleCatalog } from '../src/mastery.js';
import { accountProgressKey, MAX_PROGRESS_BYTES, mergeProgress, parseProgress, progressPayload, ProgressSync } from '../src/progress-sync.js';

const leaf = { sectionIndex: 0, sectionName: 'Main A', trackId: '0:10', trackName: 'Bass', family: 'bass', maxLevel: 4 };
const context = { styleName: 'Test', ...leaf };
function achieved(level, score = 90, counterId = 'session-a') {
  const state = initialMasteryState();
  registerStyleCatalog(state, { styleName: 'Test', leaves: [leaf] });
  recordLoopToMastery(state, { ...context, level, score, counterId });
  recordAdvancementToMastery(state, { ...context, newLevel: level, score, isMastered: level === 4 });
  return state;
}
function fixture() {
  const data = new Map(), listeners = new Map(), documents = new Map(), errors = [], statuses = [];
  let current, writes = 0;
  const backend = {
    watch(uid, next, error) {
      listeners.set(uid, { next, error });
      return () => listeners.delete(uid);
    },
    async merge(uid, combine) {
      const payload = combine(documents.get(uid) ?? null);
      if (documents.get(uid) !== payload) writes++;
      documents.set(uid, payload);
      return payload;
    },
  };
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const sync = new ProgressSync({
    backend, storage, delay: 60000,
    onProgress: state => { current = state; },
    onStatus: status => statuses.push(status), onError: error => errors.push(error),
  });
  return { sync, backend, data, storage, listeners, documents, errors, statuses,
    get current() { return current; }, get writes() { return writes; } };
}

test('merges achievements, best-score tempo and trophy dates without regressions or double-counted loops', () => {
  const a = achieved(2, 100, 'a'), b = achieved(4, 95, 'b');
  recordLoopToMastery(b, { ...context, score: 100, bpm: 140, counterId: 'b' });
  a.trophies.custom = { unlockedAt: 20 };
  b.trophies.custom = { unlockedAt: 10 };
  const merged = mergeProgress(a, b);
  assert.equal(merged.detailedStyles.Test.progress[leafKey(leaf)].highestLevel, 4);
  assert.equal(merged.detailedStyles.Test.progress[leafKey(leaf)].mastered, true);
  assert.equal(merged.styles.Test.bestScore, 100);
  assert.equal(merged.styles.Test.bestBpm, 140);
  assert.equal(merged.stats.total100Loops, 2);
  assert.equal(merged.trophies.custom.unlockedAt, 10);
  assert.equal(progressPayload(mergeProgress(merged, a)), progressPayload(merged));
  assert.equal(progressPayload(mergeProgress(a, b)), progressPayload(mergeProgress(b, a)));
});

test('historical perfect counts use a maximum; new independent session counts add and remain replay-safe', () => {
  const a = initialMasteryState(), b = initialMasteryState();
  a.stats.total100Loops = 5;
  b.stats.total100Loops = 3;
  recordLoopToMastery(a, { styleName: 'Test', score: 100, counterId: 'a' });
  recordLoopToMastery(b, { styleName: 'Test', score: 100, counterId: 'b' });
  const merged = mergeProgress(a, b);
  assert.equal(merged.stats.total100Loops, 7);
  assert.equal(mergeProgress(merged, b).stats.total100Loops, 7);
  recordLoopToMastery(merged, { styleName: 'Test', score: 100, counterId: 'a' });
  assert.equal(mergeProgress(merged, a).stats.total100Loops, 8);
});

test('mastery completed across devices can unlock its combined trophy without another recorded loop', () => {
  const otherLeaf = { ...leaf, sectionIndex: 1, sectionName: 'Main B' };
  const a = initialMasteryState(), b = initialMasteryState();
  for (const state of [a, b]) registerStyleCatalog(state, { styleName: 'Test', leaves: [leaf, otherLeaf] });
  recordAdvancementToMastery(a, { ...context, newLevel: 4, isMastered: true });
  recordAdvancementToMastery(b, { ...context, ...otherLeaf, newLevel: 4, isMastered: true });
  assert.equal(a.trophies['style-hero'], undefined);
  assert.equal(b.trophies['style-hero'], undefined);
  assert.ok(evaluateTrophies(mergeProgress(a, b)).some(trophy => trophy.id === 'style-hero'));
});

test('cloud data never imports a live streak or invents a flawless score on a higher level', () => {
  const a = achieved(2, 100), b = achieved(4, 90);
  a.stats.consecutiveOver80 = 2;
  b.stats.consecutiveOver80 = 4;
  const merged = mergeProgress(a, b);
  assert.equal(merged.stats.consecutiveOver80, 2);
  assert.equal(merged.styles.Test.has100OnHighest, false);
  assert.equal(parseProgress(progressPayload(merged)).stats.consecutiveOver80, 0);
});

test('memory checkpoints and trophies merge without inventing bonus completion on older saves', () => {
  const a = achieved(4), b = achieved(4);
  recordAdvancementToMastery(a, { ...context, newLevel: 4, memoryBars: 2, memoryPassed: true });
  recordAdvancementToMastery(b, { ...context, newLevel: 4, memoryBars: 4, memoryMastered: true });
  const saved = parseProgress(progressPayload(mergeProgress(a, b)));
  const progress = saved.detailedStyles.Test.progress[leafKey(leaf)];
  assert.equal(progress.memoryBars, 4);
  assert.equal(progress.memoryPassed, true);
  assert.equal(progress.memoryMastered, true);
  assert.equal(progress.bonusMemoryMastered, false);
  assert.ok(saved.trophies['memory-first']);
  assert.ok(saved.trophies['memory-master']);
  assert.equal(saved.trophies['bonus-memory'], undefined);
});

test('malformed and oversized cloud saves are rejected, including UTF-8 byte limits', () => {
  assert.throws(() => parseProgress('{"version":3}'), /version/);
  assert.throws(() => parseProgress('{"version":2,"styles":{"__proto__":{}}}'), /key/);
  assert.throws(() => parseProgress('{"version":2,"stats":{"total100Loops":-1}}'), /number/);
  assert.throws(() => parseProgress('{"version":2,"detailedStyles":{"x":{"catalog":[]}}}'), /object/);
  const state = achieved(1);
  state.styles.Test.category = '';
  const overhead = new TextEncoder().encode(progressPayload(state)).byteLength;
  state.styles.Test.category = 'x'.repeat(MAX_PROGRESS_BYTES - overhead);
  assert.equal(new TextEncoder().encode(progressPayload(state)).byteLength, MAX_PROGRESS_BYTES);
  state.styles.Test.category += 'x';
  assert.throws(() => progressPayload(state), /limit/);
  state.styles.Test.category = '\u00e9'.repeat(Math.ceil(MAX_PROGRESS_BYTES / 2));
  assert.throws(() => progressPayload(state), /limit/);
});

test('sign-in isolates account caches and imports guest progress only when explicitly supplied', () => {
  const f = fixture();
  f.data.set('style-trainer-mastery-v2', progressPayload(achieved(3)));
  f.sync.connect('alice', achieved(2));
  assert.equal(f.current.styles.Test.highestLevel, 2);
  const stale = f.listeners.get('alice').next;
  f.sync.connect('bob');
  assert.deepEqual(f.current.styles, {});
  stale(progressPayload(achieved(4)));
  assert.deepEqual(f.current.styles, {});
  f.sync.connect('alice');
  assert.equal(f.current.styles.Test.highestLevel, 2);
  assert.equal(parseProgress(f.data.get('style-trainer-mastery-v2')).styles.Test.highestLevel, 3);
  f.sync.disconnect();
});

test('first server read and transaction merge retain remote and concurrently updated local achievements', async () => {
  const f = fixture();
  f.documents.set('alice', progressPayload(achieved(3, 100, 'remote')));
  f.sync.connect('alice', achieved(2, 100, 'local'));
  f.sync.save(achieved(2, 100, 'local'));
  await f.sync.flush();
  assert.equal(f.writes, 0, 'must read the server before creating or updating its save');
  f.listeners.get('alice').next(f.documents.get('alice'));
  await f.sync.flush();
  assert.equal(f.current.styles.Test.highestLevel, 3);
  assert.equal(f.current.stats.total100Loops, 2);
  assert.equal(f.writes, 1);
  await f.sync.flush();
  assert.equal(f.writes, 1, 'unchanged retries must not write or add counters again');
  f.sync.disconnect();
});

test('account switching ignores an old in-flight transaction result', async () => {
  const f = fixture();
  let finish;
  f.backend.merge = async (uid, combine) => {
    const value = combine(null);
    await new Promise(resolve => { finish = resolve; });
    return value;
  };
  f.sync.connect('alice', achieved(4));
  f.listeners.get('alice').next(null);
  const write = f.sync.flush();
  f.sync.connect('bob');
  finish();
  await write;
  assert.deepEqual(f.current.styles, {});
  assert.equal(f.sync.uid, 'bob');
  f.sync.disconnect();
});

test('a local edit during a transaction is kept and written on the next flush', async () => {
  const f = fixture();
  const merge = f.backend.merge;
  let finish;
  f.backend.merge = async (uid, combine) => {
    await new Promise(resolve => { finish = resolve; });
    return merge(uid, combine);
  };
  f.sync.connect('alice', achieved(2));
  f.listeners.get('alice').next(null);
  const write = f.sync.flush();
  f.sync.save(achieved(4));
  finish();
  await write;
  assert.equal(f.current.styles.Test.highestLevel, 4);
  f.backend.merge = merge;
  await f.sync.flush();
  assert.equal(parseProgress(f.documents.get('alice')).styles.Test.highestLevel, 4);
  f.sync.disconnect();
});

test('separate tabs merge their account cache before saving offline progress', () => {
  const f = fixture();
  f.sync.connect('alice', achieved(2, 100, 'tab-a'));
  f.storage.setItem(accountProgressKey('alice'), progressPayload(achieved(3, 100, 'tab-b')));
  f.sync.save(f.current);
  assert.equal(f.current.styles.Test.highestLevel, 3);
  assert.equal(f.current.stats.total100Loops, 2);
  f.sync.disconnect();
});

test('permission failures and malformed saves are visible and do not overwrite cloud or corrupt local data', async () => {
  const f = fixture();
  f.sync.connect('alice', achieved(2));
  f.listeners.get('alice').error(new Error('permission-denied'));
  f.sync.save(achieved(3));
  await f.sync.flush();
  assert.equal(f.statuses.at(-1), 'error');
  assert.match(f.errors[0].message, /permission/);
  assert.equal(f.writes, 0);
  f.sync.connect('alice');
  f.listeners.get('alice').next('not-json');
  await f.sync.flush();
  assert.equal(f.writes, 0);
  assert.equal(f.current.styles.Test.highestLevel, 3);
  f.data.set(accountProgressKey('bob'), 'corrupt-local');
  f.sync.connect('bob');
  f.sync.save(achieved(4));
  assert.equal(f.data.get(accountProgressKey('bob')), 'corrupt-local');
  assert.equal(f.listeners.has('bob'), false);
  f.sync.disconnect();
});

test('failed cloud transactions retain local progress and can be retried', async () => {
  const f = fixture();
  const merge = f.backend.merge;
  f.backend.merge = async () => { throw new Error('unavailable'); };
  f.sync.connect('alice', achieved(3));
  f.listeners.get('alice').next(null);
  await f.sync.flush();
  assert.equal(f.statuses.at(-1), 'error');
  assert.equal(f.current.styles.Test.highestLevel, 3);
  assert.equal(parseProgress(f.data.get(accountProgressKey('alice'))).styles.Test.highestLevel, 3);
  f.backend.merge = merge;
  await f.sync.flush();
  assert.equal(f.statuses.at(-1), 'synced');
  assert.equal(parseProgress(f.documents.get('alice')).styles.Test.highestLevel, 3);
  f.sync.disconnect();
});
