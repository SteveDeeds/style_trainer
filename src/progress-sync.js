import { initialMasteryState } from './mastery.js';

export const MAX_PROGRESS_BYTES = 750000;
export const accountProgressKey = uid => `style-trainer-mastery-v2-user:${uid}`;

const object = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid saved progress object.');
  if (Object.keys(value).some(key => ['__proto__', 'constructor', 'prototype'].includes(key))) {
    throw new Error('Invalid saved progress key.');
  }
  return value;
};
const number = (value = 0) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid saved progress number.');
  return value;
};
const text = (value = '') => {
  if (typeof value !== 'string') throw new Error('Invalid saved progress text.');
  return value;
};
const flag = (value = false) => {
  if (typeof value !== 'boolean') throw new Error('Invalid saved progress flag.');
  return value;
};
const map = (value, read) => Object.fromEntries(Object.entries(object(value ?? {}))
  .sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, read(object(entry))]));

const score = value => ({
  bestScore: number(value.bestScore),
  bestBpm: number(value.bestBpm),
});
const progress = value => ({
  ...score(value),
  highestLevel: number(value.highestLevel),
  mastered: flag(value.mastered),
  has100: flag(value.has100),
  memoryBars: number(value.memoryBars),
  memoryPassed: flag(value.memoryPassed),
  memoryMastered: flag(value.memoryMastered),
  bonusMemoryMastered: flag(value.bonusMemoryMastered),
});

export function readProgress(value) {
  const state = object(value);
  if (state.version !== 2) throw new Error('Unsupported saved progress version.');
  const stats = object(state.stats ?? {});
  const perfectLoops = Object.fromEntries(Object.entries(object(stats.perfectLoops ?? {}))
    .sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => [key, number(count)]));
  const legacy100Loops = number(stats.legacy100Loops ?? stats.total100Loops);
  const total100Loops = number(legacy100Loops + Object.values(perfectLoops).reduce((sum, count) => sum + count, 0));
  return {
    version: 2,
    styles: map(state.styles, entry => ({
      name: text(entry.name), category: text(entry.category),
      ...score(entry),
      highestLevel: number(entry.highestLevel), maxLevel: number(entry.maxLevel),
      mastered: flag(entry.mastered), hasEver100: flag(entry.hasEver100),
      has100OnHighest: flag(entry.has100OnHighest),
      levels: map(entry.levels, level => ({ bestScore: number(level.bestScore), has100: flag(level.has100) })),
    })),
    detailedStyles: map(state.detailedStyles, entry => ({
      name: text(entry.name), category: text(entry.category),
      catalog: map(entry.catalog, leaf => {
        const parts = leaf.styleParts ?? [];
        if (!Array.isArray(parts) || parts.some(part => !['rhythm', 'bass', 'chord', 'pad', 'phrase'].includes(part))) {
          throw new Error('Invalid saved style parts.');
        }
        const family = text(leaf.family);
        if (!['drums', 'bass', 'chords'].includes(family)) throw new Error('Invalid saved instrument family.');
        return {
          sectionIndex: number(leaf.sectionIndex), sectionName: text(leaf.sectionName),
          trackId: text(leaf.trackId), trackName: text(leaf.trackName), family,
          styleParts: [...new Set(parts)].sort(), maxLevel: number(leaf.maxLevel),
        };
      }),
      progress: map(entry.progress, progress),
    })),
    legacyStyles: Object.fromEntries(Object.entries(object(state.legacyStyles ?? {}))
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [key, flag(value)])),
    trophies: map(state.trophies, entry => ({ unlockedAt: number(entry.unlockedAt) })),
    stats: {
      total100Loops, legacy100Loops, perfectLoops,
      consecutiveOver80: number(stats.consecutiveOver80),
      speedLadderGraduated: flag(stats.speedLadderGraduated),
      randomHarmonyQualified: flag(stats.randomHarmonyQualified),
      highVelocity: flag(stats.highVelocity),
    },
  };
}

const union = (a, b, combine) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])]
  .sort().map(key => [key, a[key] === undefined ? b[key] : b[key] === undefined ? a[key] : combine(a[key], b[key])]));
const best = (a, b) => b.bestScore > a.bestScore ? score(b) : a.bestScore > b.bestScore ? score(a) :
  { bestScore: a.bestScore, bestBpm: Math.max(a.bestBpm, b.bestBpm) };
const label = (a, b) => a > b ? a : b;

export function mergeProgress(local, remote) {
  const a = readProgress(local), b = readProgress(remote);
  const perfectLoops = union(a.stats.perfectLoops, b.stats.perfectLoops, Math.max);
  const legacy100Loops = Math.max(a.stats.legacy100Loops, b.stats.legacy100Loops);
  return readProgress({
    version: 2,
    styles: union(a.styles, b.styles, (x, y) => {
      const highestLevel = Math.max(x.highestLevel, y.highestLevel);
      const levels = union(x.levels, y.levels, (u, v) => ({
        bestScore: Math.max(u.bestScore, v.bestScore), has100: u.has100 || v.has100,
      }));
      return {
        name: label(x.name, y.name), category: label(x.category, y.category), ...best(x, y),
        highestLevel, maxLevel: Math.max(x.maxLevel, y.maxLevel), levels,
        mastered: x.mastered || y.mastered, hasEver100: x.hasEver100 || y.hasEver100,
        has100OnHighest: Boolean(levels[highestLevel]?.has100 ||
          (x.highestLevel === highestLevel && x.has100OnHighest) ||
          (y.highestLevel === highestLevel && y.has100OnHighest)),
      };
    }),
    detailedStyles: union(a.detailedStyles, b.detailedStyles, (x, y) => ({
      name: label(x.name, y.name), category: label(x.category, y.category),
      catalog: union(x.catalog, y.catalog, (u, v) => ({
        sectionIndex: Math.max(u.sectionIndex, v.sectionIndex),
        sectionName: label(u.sectionName, v.sectionName), trackId: label(u.trackId, v.trackId),
        trackName: label(u.trackName, v.trackName), family: label(u.family, v.family),
        maxLevel: Math.max(u.maxLevel, v.maxLevel),
        styleParts: [...new Set([...u.styleParts, ...v.styleParts])].sort(),
      })),
      progress: union(x.progress, y.progress, (u, v) => ({
        ...best(u, v), highestLevel: Math.max(u.highestLevel, v.highestLevel),
        mastered: u.mastered || v.mastered, has100: u.has100 || v.has100,
        memoryBars: Math.max(u.memoryBars, v.memoryBars),
        memoryPassed: u.memoryPassed || v.memoryPassed,
        memoryMastered: u.memoryMastered || v.memoryMastered,
        bonusMemoryMastered: u.bonusMemoryMastered || v.bonusMemoryMastered,
      })),
    })),
    legacyStyles: union(a.legacyStyles, b.legacyStyles, (x, y) => x || y),
    trophies: union(a.trophies, b.trophies, (x, y) => ({ unlockedAt: Math.min(x.unlockedAt, y.unlockedAt) })),
    stats: {
      legacy100Loops, perfectLoops,
      consecutiveOver80: a.stats.consecutiveOver80,
      speedLadderGraduated: a.stats.speedLadderGraduated || b.stats.speedLadderGraduated,
      randomHarmonyQualified: a.stats.randomHarmonyQualified || b.stats.randomHarmonyQualified,
      highVelocity: a.stats.highVelocity || b.stats.highVelocity,
    },
  });
}

export function progressPayload(state) {
  const saved = readProgress(state);
  // A live streak belongs to one practice session, never to a combination of devices.
  saved.stats.consecutiveOver80 = 0;
  const payload = JSON.stringify(saved);
  if (new TextEncoder().encode(payload).byteLength > MAX_PROGRESS_BYTES) {
    throw new Error('Progress exceeds the cloud save limit. Your local progress is still available.');
  }
  return payload;
}

export function parseProgress(payload) {
  if (typeof payload !== 'string' || new TextEncoder().encode(payload).byteLength > MAX_PROGRESS_BYTES) {
    throw new Error('Invalid cloud progress payload.');
  }
  return readProgress(JSON.parse(payload));
}

export class ProgressSync {
  constructor({ backend, storage, onProgress, onStatus, onError, delay = 1500 }) {
    this.backend = backend;
    this.storage = storage;
    this.onProgress = onProgress;
    this.onStatus = onStatus;
    this.onError = onError;
    this.delay = delay;
    this.state = initialMasteryState();
    this.uid = null;
    this.generation = 0;
    this.revision = 0;
    this.ready = false;
    this.writing = false;
  }

  disconnect() {
    clearTimeout(this.timer);
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.uid = null;
    this.generation++;
    this.ready = false;
    this.writing = false;
  }

  connect(uid, guest = null) {
    this.disconnect();
    this.uid = uid;
    const generation = this.generation;
    this.failed = false;
    this.localSaveBlocked = false;
    let local = initialMasteryState();
    try {
      const saved = this.storage.getItem(accountProgressKey(uid));
      if (saved) local = parseProgress(saved);
    } catch (error) {
      this.localSaveBlocked = true;
      this.state = guest ? readProgress(guest) : initialMasteryState();
      this.onProgress(structuredClone(this.state));
      this.failed = true;
      this.onStatus('error');
      this.onError(error);
      return;
    }
    this.state = guest ? mergeProgress(local, guest) : readProgress(local);
    this.state.stats.consecutiveOver80 = 0;
    this.publish();
    this.onStatus('loading');
    this.unsubscribe = this.backend.watch(uid, remote => {
      if (this.generation !== generation) return;
      try {
        this.state = mergeProgress(this.state, remote ? parseProgress(remote) : initialMasteryState());
        this.ready = true;
        this.failed = false;
        this.publish();
        if (progressPayload(this.state) !== remote) this.schedule();
        else this.onStatus('synced');
      } catch (error) {
        this.ready = false;
        this.failed = true;
        this.onStatus('error');
        this.onError(error);
      }
    }, error => {
      if (this.generation !== generation) return;
      this.ready = false;
      this.failed = true;
      this.onStatus('error');
      this.onError(error);
    });
  }

  publish() {
    try {
      if (this.localSaveBlocked) throw new Error('Local account progress could not be read; its saved copy has not been overwritten.');
      const saved = this.storage.getItem(accountProgressKey(this.uid));
      if (saved) this.state = mergeProgress(this.state, parseProgress(saved));
      this.storage.setItem(accountProgressKey(this.uid), progressPayload(this.state));
    }
    catch (error) { this.onError(error); }
    this.onProgress(structuredClone(this.state));
  }

  save(state) {
    this.state = readProgress(state);
    this.revision++;
    this.publish();
    this.schedule();
  }

  schedule() {
    clearTimeout(this.timer);
    this.onStatus(this.failed ? 'error' : this.ready ? 'pending' : 'loading');
    if (this.ready && !this.writing) this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  async flush() {
    clearTimeout(this.timer);
    if (!this.uid || !this.ready || this.writing) return;
    const uid = this.uid, generation = this.generation, revision = this.revision;
    const local = structuredClone(this.state);
    this.writing = true;
    this.onStatus('saving');
    try {
      const merged = await this.backend.merge(uid, remote =>
        progressPayload(mergeProgress(local, remote ? parseProgress(remote) : initialMasteryState())));
      if (this.generation !== generation) return;
      this.state = mergeProgress(this.state, parseProgress(merged));
      this.publish();
      this.writing = false;
      this.failed = false;
      if (this.revision !== revision || progressPayload(this.state) !== merged) this.schedule();
      else this.onStatus('synced');
    } catch (error) {
      if (this.generation !== generation) return;
      this.writing = false;
      this.failed = true;
      this.onStatus('error');
      this.onError(error);
    }
  }
}
