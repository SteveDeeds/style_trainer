export const LAYERS = {
  full: ['Early pitched notes + kicks', 'Add chord shapes, beat roots + snares', 'Add other pulse notes + hi-hats', 'All source notes'],
  drums: ['Kick notes first', 'Add snare / cross-stick notes', 'Add on-pulse hi-hat notes', 'All source drums / percussion / fills'],
  bass: ['Early on-pulse roots', 'Add remaining on-pulse roots', 'Add other on-pulse notes', 'All source bass notes'],
  chords: ['One voice on early pulses', 'Add chord shapes on those attacks', 'Add remaining on-pulse notes', 'All source chord notes'],
};
const partLayers = {
  pad: ['One voice at each entry', 'Add a second voice', 'Add a third voice', 'All source pad notes'],
  phrase: ['Strong-pulse phrase notes', 'Add remaining on-pulse notes', 'Add accented offbeat notes', 'All source phrase notes'],
};
const kickPitches = [33, 35, 36];
const snarePitches = [31, 37, 38, 40];
export const practiceLayers = track => partLayers[track.stylePart] ?? LAYERS[track.part];
const pitchClasses = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const pitchName = pitch => `${pitchClasses[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
export const partOf = n => n.yamaha?.destination === 8 || n.yamaha?.destination === 9 ? 'drums' :
  n.yamaha?.destination === 10 ? 'bass' :
  n.channel === 9 || n.bank === 127 || n.bank === 126 ? 'drums' :
  (n.program >= 32 && n.program <= 39) || /bass/i.test(n.trackName) ? 'bass' : 'chords';

export const trackIdOf = note => `${note.track}:${note.channel}`;

export const STYLE_PARTS = {
  rhythm: 'Rhythm', bass: 'Bass', chord: 'Chord', pad: 'Pad', phrase: 'Phrase',
};
const destinationParts = {
  8: 'rhythm', 9: 'rhythm', 10: 'bass', 11: 'chord', 12: 'chord',
  13: 'pad', 14: 'phrase', 15: 'phrase',
};
export function stylePartOf(note, sourceType) {
  const destination = note.yamaha?.destination;
  if (Object.hasOwn(destinationParts, destination)) return destinationParts[destination];
  if (sourceType === 'style' && Object.hasOwn(destinationParts, note.channel)) {
    return destinationParts[note.channel];
  }
  const family = partOf(note);
  return family === 'drums' ? 'rhythm' : family === 'bass' ? 'bass' : 'chord';
}

export function styleTracks(style) {
  const tracks = new Map();
  const trackCounts = new Map();
  const families = ['Piano', 'Chromatic percussion', 'Organ', 'Guitar', 'Bass', 'Strings', 'Ensemble', 'Brass', 'Reed', 'Pipe', 'Synth lead', 'Synth pad', 'Synth effects', 'Ethnic', 'Percussive', 'Sound effects'];
  for (const note of style.notes) {
    const id = trackIdOf(note);
    if (!tracks.has(id)) {
      const part = partOf(note);
      trackCounts.set(note.track, (trackCounts.get(note.track) ?? 0) + 1);
      tracks.set(id, {
        id, part, stylePart: stylePartOf(note, style.sourceType), channel: note.channel, track: note.track,
        name: `${part === 'drums' ? 'Drums' : part === 'bass' ? 'Bass' : families[Math.floor(note.program / 8)]} · Track ${note.track + 1} / Ch ${note.channel + 1}${part === 'drums' ? '' : ` · GM ${note.program + 1}`}`,
        trackName: (note.trackName ?? '').replace(/\0/g, '').trim(),
      });
    }
  }
  return [...tracks.values()].sort((a, b) => a.track - b.track || a.channel - b.channel).map(track => ({
    ...track, name: track.trackName && trackCounts.get(track.track) === 1 ?
      `${track.trackName} · ${track.name}` : track.name,
  }));
}

export function inferChord(notes) {
  if (!notes.length) return null;
  const pitches = [...new Set(notes.map(n => n.pitch % 12))];
  const lowest = Math.min(...notes.map(n => n.pitch)) % 12;
  let best = { root: lowest, minor: false, score: -1 };
  for (const root of pitches) {
    for (const minor of [false, true]) {
      const score = [0, minor ? 3 : 4, 7].reduce((s, interval) =>
        s + (pitches.includes((root + interval) % 12) ? 2 : 0), 0) + (root === lowest ? .5 : 0);
      if (score > best.score) best = { root, minor, score };
    }
  }
  const intervals = pitches.map(p => (p - best.root + 12) % 12);
  const seventh = intervals.includes(11) ? 'maj7' : intervals.includes(10) ? '7' : '';
  return { ...best, name: pitchClasses[best.root] + (best.minor ? 'm' : '') + seventh };
}

function onMainBeat(tick, ppq, denominator) {
  const beat = tick / (ppq * 4 / denominator);
  return Math.abs(beat - Math.round(beat)) < .06;
}

function pulseInfo(ppq, meter) {
  const compound = meter.denominator === 8 && meter.numerator > 3 && meter.numerator % 3 === 0;
  return { ticks: ppq * 4 / meter.denominator * (compound ? 3 : 1), count: meter.numerator / (compound ? 3 : 1) };
}

function rankBarNotes(notes, { start, ppq, meter, sourceType, rootAt, voices }) {
  const pulse = pulseInfo(ppq, meter);
  const position = note => (note.tick - start) / pulse.ticks;
  const onPulse = note => Math.abs(position(note) - Math.round(position(note))) < .06;
  const early = note => (onPulse(note) ? Math.round(position(note)) : position(note)) <
    Math.min(2, Math.ceil(pulse.count / 2));
  const tracks = new Map();
  for (const note of notes) {
    const id = trackIdOf(note);
    if (!tracks.has(id)) tracks.set(id, []);
    tracks.get(id).push(note);
  }
  const ranked = [];
  for (const [id, trackNotes] of tracks) {
    const groups = groupNotes(trackNotes);
    const earlyGroups = groups.filter(group => early(group.notes[0]));
    const earlyPulses = earlyGroups.filter(group => onPulse(group.notes[0]));
    const entries = new Set((earlyPulses.length ? earlyPulses : earlyGroups.length ? earlyGroups.slice(0, 1) : groups.slice(0, 1))
      .map(group => group.tick));
    const offbeatVelocity = Math.max(0, ...trackNotes.filter(note => !onPulse(note)).map(note => note.velocity ?? 100));
    for (const group of groups) {
      const reference = voices.get(id) ?? (trackNotes[0].part === 'bass' ? 36 : 60);
      const ordered = [...group.notes].sort((a, b) =>
        Number(b.pitch % 12 === rootAt(b)) - Number(a.pitch % 12 === rootAt(a)) ||
        Math.abs(a.pitch - reference) - Math.abs(b.pitch - reference) || a.pitch - b.pitch);
      const voice = ordered[0].pitch;
      voices.set(id, voice);
      const pitches = [...new Set(ordered.map(note => note.pitch))];
      for (const note of ordered) {
        const stylePart = stylePartOf(note, sourceType);
        const beat = onPulse(note);
        let tier;
        if (note.part === 'drums') {
          tier = [1, 2, 3, 4].find(level => drumLayer(note, level, ppq, meter));
        } else if (note.part === 'bass') {
          const root = note.pitch % 12 === rootAt(note);
          tier = beat && root ? early(note) ? 1 : 2 : beat ? 3 : 4;
        } else if (stylePart === 'pad') {
          tier = Math.min(4, pitches.indexOf(note.pitch) + 1);
        } else if (stylePart === 'phrase') {
          const index = Math.round(position(note));
          tier = beat ? index === 0 || index === Math.floor(pulse.count / 2) ? 1 : 2 :
            (note.velocity ?? 100) === offbeatVelocity ? 3 : 4;
        } else {
          tier = entries.has(note.tick) ? note.pitch === voice ? 1 : 2 : beat ? 3 : 4;
        }
        ranked.push({
          note, tier, start,
          chordShape: note.part === 'chords' && stylePart !== 'pad' && stylePart !== 'phrase',
          pulseOffset: position(note),
          voiceOrder: note.part === 'drums' ? Number(!beat) :
            note.part === 'bass' ? Number(note.pitch % 12 !== rootAt(note)) : pitches.indexOf(note.pitch),
        });
      }
    }
  }
  return ranked;
}

function reserveChordSteps(units) {
  const tracks = new Map();
  for (const entry of units.filter(entry => entry.chordShape)) {
    const track = trackIdOf(entry.note);
    if (!tracks.has(track)) tracks.set(track, []);
    tracks.get(track).push(entry);
  }
  for (const notes of tracks.values()) {
    for (let stage = 3; stage >= 2; stage--) {
      if (notes.some(entry => entry.tier === stage + 1)) continue;
      const candidates = notes.filter(entry => entry.tier > 1 && entry.tier <= stage);
      if (!candidates.length) continue;
      const wholeAttack = stage === 3 && candidates.some(entry => entry.tier === 3);
      candidates.sort((a, b) => b.tier - a.tier ||
        (wholeAttack ? b.pulseOffset - a.pulseOffset : b.voiceOrder - a.voiceOrder) ||
        b.pulseOffset - a.pulseOffset);
      const last = candidates[0];
      // Keep early roots intact; reserve a later attack, or a consistent extra voice.
      for (const entry of candidates) {
        if (Math.abs(entry.pulseOffset - last.pulseOffset) < .06 &&
            (wholeAttack || entry.voiceOrder === last.voiceOrder)) entry.tier = stage + 1;
      }
    }
  }
}

function prioritizeRecurringNotes(units) {
  const activeBars = new Map();
  const patterns = new Map();
  for (const entry of units) {
    const track = trackIdOf(entry.note);
    if (!activeBars.has(track)) activeBars.set(track, new Set());
    activeBars.get(track).add(entry.start);
    const pitch = entry.note.pitch;
    const instrument = kickPitches.includes(pitch) ? 'kick' :
      snarePitches.includes(pitch) ? 'snare' : pitch;
    const role = `${track}:${entry.note.part}:${entry.note.part === 'drums' ? instrument : entry.voiceOrder}`;
    if (!patterns.has(role)) patterns.set(role, []);
    const cohorts = patterns.get(role);
    let cohort = cohorts.find(candidate =>
      Math.abs(candidate.offset - entry.pulseOffset) < .06 &&
      candidate.members.every(member => member.start !== entry.start));
    if (!cohort) {
      cohort = { track, offset: entry.pulseOffset, members: [], tier: entry.tier };
      cohorts.push(cohort);
    }
    cohort.members.push(entry);
    cohort.tier = Math.max(cohort.tier, entry.tier);
  }
  const cohorts = [...patterns.values()].flat();
  const recurringTracks = new Set();
  for (const cohort of cohorts) {
    cohort.recurring = cohort.members.length > 1 && cohort.members.length === activeBars.get(cohort.track).size;
    if (cohort.recurring) recurringTracks.add(cohort.track);
  }
  if (!recurringTracks.size) return;
  for (const cohort of cohorts) {
    if (!cohort.recurring && recurringTracks.has(cohort.track)) cohort.tier = Math.max(3, cohort.tier);
  }
  // Reserve whole recurring gestures, rather than a different note in each bar.
  for (let stage = 3; stage >= 1; stage--) {
    let eligible = cohorts.filter(cohort => cohort.tier <= stage);
    const budget = units.length - Math.max(0, Math.min(4, units.length) - stage);
    let size = eligible.reduce((sum, cohort) => sum + cohort.members.length, 0);
    let needsAddition = !cohorts.some(cohort => cohort.tier === stage + 1);
    while (eligible.length > 1 && (size > budget || needsAddition)) {
      eligible.sort((a, b) => Number(a.recurring) - Number(b.recurring) ||
        b.tier - a.tier || b.offset - a.offset);
      const deferred = eligible.shift();
      deferred.tier = stage + 1;
      size -= deferred.members.length;
      needsAddition = false;
    }
  }
  for (const cohort of cohorts) {
    for (const entry of cohort.members) {
      entry.tier = cohort.tier;
      entry.recurring = cohort.recurring;
    }
  }
}

function selectLevelNotes(ranked, level) {
  if (level === 4) return ranked.map(entry => entry.note);
  // Scoring requires one input per pitch/onset, even if several source notes share it.
  const units = new Map();
  for (const entry of ranked) {
    const key = `${entry.note.tick}:${entry.note.pitch}`;
    const existing = units.get(key);
    if (existing) {
      existing.notes.push(entry.note);
      existing.tier = Math.min(existing.tier, entry.tier);
      existing.voiceOrder = Math.min(existing.voiceOrder, entry.voiceOrder);
    } else {
      units.set(key, { ...entry, notes: [entry.note] });
    }
  }
  reserveChordSteps([...units.values()]);
  prioritizeRecurringNotes([...units.values()].filter(entry => !entry.chordShape));
  const byBar = new Map();
  for (const entry of units.values()) {
    if (!byBar.has(entry.start)) byBar.set(entry.start, []);
    byBar.get(entry.start).push(entry);
  }
  const bars = [...byBar.values()].map(notes => ({
    notes: notes.sort((a, b) =>
      a.tier - b.tier || Number(Boolean(b.recurring)) - Number(Boolean(a.recurring)) ||
      a.voiceOrder - b.voiceOrder || a.note.tick - b.note.tick || a.note.pitch - b.note.pitch),
    count: 0,
  }));
  const total = units.size;
  let count = 0;
  for (let stage = 1; stage <= level; stage++) {
    const previous = count;
    for (const bar of bars) {
      bar.desired = Math.min(bar.notes.length, Math.max(stage, bar.notes.filter(entry => entry.tier <= stage).length));
    }
    const remainingLevels = Math.max(0, Math.min(4, total) - stage);
    while (count < total - remainingLevels) {
      let candidates = bars.filter(bar => bar.count < bar.desired);
      if (!candidates.length) {
        if (count > previous) break;
        candidates = bars.filter(bar => bar.count < bar.notes.length);
      }
      if (!candidates.length) break;
      // Cover each bar before extending a denser bar; equal priorities grow round-robin.
      candidates.sort((a, b) =>
        Number(b.count < Math.min(stage, b.notes.length)) - Number(a.count < Math.min(stage, a.notes.length)) ||
        a.notes[a.count].tier - b.notes[b.count].tier ||
        Number(Boolean(b.notes[b.count].recurring)) - Number(Boolean(a.notes[a.count].recurring)) ||
        a.notes[a.count].voiceOrder - b.notes[b.count].voiceOrder ||
        a.count - b.count || a.notes[a.count].note.tick - b.notes[b.count].note.tick);
      candidates[0].count++;
      count++;
    }
  }
  return bars.flatMap(bar => bar.notes.slice(0, bar.count).flatMap(entry => entry.notes));
}

function drumLayer(n, level, ppq, meter) {
  if (level === 4) return true;
  if (kickPitches.includes(n.pitch)) return true;
  if (level >= 2 && snarePitches.includes(n.pitch)) return true;
  const pulseTicks = pulseInfo(ppq, meter).ticks;
  const pulse = n.tick / pulseTicks;
  const onPulse = Math.abs(pulse - Math.round(pulse)) < .06;
  return level >= 3 && [42, 44, 46].includes(n.pitch) && onPulse;
}

function harmonyChanges(notes) {
  const harmonic = notes.filter(note => note.part === 'chords');
  const changes = [];
  for (const group of groupNotes(harmonic)) {
    const sounding = harmonic.filter(note => note.tick <= group.tick && note.tick + note.duration > group.tick);
    // A lone passing/arpeggio note must not replace the established chord root.
    if (new Set(sounding.map(note => note.pitch % 12)).size < 2) continue;
    changes.push({ tick: group.tick, chord: inferChord(sounding) });
  }
  return changes;
}

function keySignature(key) {
  const match = /^([A-G])([b#]?)(m?)$/.exec(key);
  if (!match) throw new Error('Choose a known major or minor key signature.');
  const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const tonic = (natural[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + 12) % 12;
  return { tonic, minor: Boolean(match[3]) };
}

export function masteryFanfarePitches(key) {
  const { tonic, minor } = keySignature(key);
  return [0, 0, 0, minor ? 3 : 4, 7, 12, 7, 12].map(interval => 60 + tonic + interval);
}

export function diatonicChord(key, degree, kind = 'seventh') {
  const { tonic, minor } = keySignature(key);
  if (!Number.isInteger(degree) || degree < 0 || degree > 6) throw new Error('Choose a scale degree from 0 to 6.');
  if (!['triad', 'seventh', 'ninth', 'sus4'].includes(kind)) throw new Error('Choose a supported chord type.');
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const names = /b|^F$|^Dm$|^Gm$|^Cm$|^Fm$/.test(key) ?
    ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] :
    ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const root = (tonic + scale[degree]) % 12;
  const intervals = Array.from({ length: 7 }, (_, index) =>
    (scale[(degree + index) % 7] - scale[degree] + 12) % 12);
  const diminished = intervals[4] === 6;
  const chordMinor = intervals[2] === 3;
  if ((kind === 'ninth' && (intervals[1] !== 2 || diminished)) ||
      (kind === 'sus4' && (intervals[3] !== 5 || diminished))) kind = 'seventh';
  const chordIntervals = kind === 'sus4' ? [0, 5, 7] : [0, intervals[2], intervals[4]];
  let quality = kind === 'sus4' ? 'sus4' : diminished ? 'dim' : chordMinor ? 'm' : '';
  if (kind === 'seventh' || kind === 'ninth') {
    chordIntervals.push(intervals[6]);
    quality = diminished ? 'm7b5' : chordMinor ? 'm7' : intervals[6] === 11 ? 'maj7' : '7';
  }
  if (kind === 'ninth') {
    chordIntervals.push(2);
    quality = chordMinor ? 'm9' : intervals[6] === 11 ? 'maj9' : '9';
  }
  const chord = { root, intervals, minor: chordMinor, chordIntervals, name: names[root] + quality };
  // A four-voice ninth voicing omits the fifth rather than adding source notes.
  if (kind === 'ninth') chord.voicingIntervals = [0, intervals[2], 2, intervals[6]];
  return chord;
}

export function randomHarmony(key, bars, random = Math.random) {
  keySignature(key);
  if (!Number.isInteger(bars) || bars < 1 || bars > 8) throw new Error('Random harmony needs 1 to 8 bars.');
  const sample = () => {
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error('Random source must return a value from 0 up to, but not including, 1.');
    return value;
  };
  let previous = -1;
  return Array.from({ length: bars }, () => {
    const choices = Array.from({ length: 6 }, (_, degree) => degree).filter(degree => degree !== previous);
    const degree = choices[Math.floor(sample() * choices.length)];
    previous = degree;
    const color = sample();
    const kind = color < .5 ? 'triad' : color < .9 ? 'seventh' : color < .95 ? 'ninth' : 'sus4';
    return diatonicChord(key, degree, kind);
  });
}

export function initialHarmony(style, bars, random = Math.random) {
  return style.sourceType === 'style' ? randomHarmony('C', bars, random) : null;
}

function reharmonize(notes, harmony, barTicks, ppq, denominator) {
  const changes = harmonyChanges(notes);
  return notes.flatMap(note => {
    if (note.part === 'drums') return note;
    const bar = Math.floor(note.tick / barTicks);
    if (note.yamaha) {
      const pitch = transposeYamaha(note, harmony[bar]);
      let active = { ...note, pitch, pitchChanges: [] };
      const segments = [active];
      const end = note.tick + note.duration;
      const range = note.yamaha.ranges.length === 1 ? note.yamaha.ranges[0] :
        note.pitch < note.yamaha.lowBoundary ? note.yamaha.ranges[0] :
          note.pitch > note.yamaha.highBoundary ? note.yamaha.ranges[2] : note.yamaha.ranges[1];
      for (let changeBar = bar + 1; changeBar < harmony.length && changeBar * barTicks < note.tick + note.duration; changeBar++) {
        const tick = changeBar * barTicks;
        if (range.rtr === 0) active.pitchChanges.push({ tick, action: 'stop' });
        else if (range.rtr === 1 || range.rtr === 2) {
          const previous = harmony[changeBar - 1];
          const destination = harmony[changeBar];
          const previousTones = previous.chordIntervals ?? previous.intervals;
          const tones = destination.chordIntervals ?? destination.intervals;
          if (previous.root === destination.root && previousTones.length === tones.length &&
              previousTones.every((tone, index) => tone === tones[index])) continue;
          const nextPitch = transposeYamaha(note, destination, { toRoot: range.rtr === 2 });
          if (nextPitch === active.pitch) continue;
          // New attacks must be visible and scoreable, not just playback-only RTR events.
          active.duration = tick - active.tick;
          active = { ...note, tick, pitch: nextPitch, duration: end - tick, pitchChanges: [] };
          segments.push(active);
        } else if (range.rtr === 3 || range.rtr === 4) {
          active.pitchChanges.push({ tick, action: 'retrigger',
            pitch: transposeYamaha(note, harmony[changeBar], { toRoot: range.rtr === 4 }) });
        } else if (range.rtr === 5) {
          throw new Error(`Yamaha NOTE GENERATOR RTR is not supported for ${note.yamaha.name}; generator metadata is not present in this MIDI file.`);
        }
      }
      return segments;
    }
    const inBar = notes.filter(n => n.tick >= bar * barTicks && n.tick < (bar + 1) * barTicks);
    const sourceChord = changes.filter(change => change.tick <= note.tick).at(-1)?.chord ??
      changes.find(change => change.tick >= bar * barTicks && change.tick < (bar + 1) * barTicks)?.chord ??
      inferChord(inBar.filter(n => n.part === 'chords'));
    const bass = inBar.filter(n => n.part === 'bass');
    const sourceRoot = sourceChord?.root ??
      (bass.find(n => onMainBeat(n.tick, ppq, denominator)) ?? bass[0])?.pitch % 12;
    if (sourceRoot === undefined) throw new Error('Cannot infer source harmony for a pitched bar. Select another section.');
    const destination = harmony[bar];
    const sourceScale = sourceChord?.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const interval = (note.pitch - sourceRoot + 12) % 12;
    let degree = sourceScale.reduce((best, value, index) =>
      Math.abs(value - interval) < Math.abs(sourceScale[best] - interval) ? index : best, 0);
    if (interval === 10 || interval === 11) degree = 6;
    const shift = (destination.root - sourceRoot + 18) % 12 - 6;
    const tones = destination.voicingIntervals ?? destination.chordIntervals;
    const targetInterval = note.part === 'chords' && tones && [0, 2, 4, 6].includes(degree) ?
      tones[Math.min(degree / 2, tones.length - 1)] : destination.intervals[degree];
    let pitch = note.pitch + shift + targetInterval - interval;
    while (pitch < 0) pitch += 12;
    while (pitch > 127) pitch -= 12;
    return { ...note, pitch };
  });
}

export function buildExercise(style, { section = 0, bars = 4, focus = 'full', level = 1, trackId = null, harmony = null } = {}) {
  const selectedTrack = trackId === null ? null : styleTracks(style).find(track => track.id === trackId);
  if (trackId !== null && !selectedTrack) throw new Error('The selected track does not exist in this style.');
  if (selectedTrack) focus = selectedTrack.part;
  if (!Number.isInteger(bars) || bars < 1 || bars > 8) throw new Error('Exercise length must be 1 to 8 bars.');
  if (!LAYERS[focus] || !Number.isInteger(level) || level < 1 || level > LAYERS[focus].length) throw new Error('Invalid practice focus or density level.');
  const selected = style.sections[section];
  if (!selected) throw new Error('The selected style section does not exist.');
  if (selected.end <= selected.start) throw new Error('The selected section has no duration.');
  const meter = style.meters.filter(m => m.tick <= selected.start).at(-1) ?? { numerator: 4, denominator: 4 };
  const barTicks = style.ppq * 4 * meter.numerator / meter.denominator;
  const durationTicks = bars * barTicks;
  const available = selected.end - selected.start;
  if (style.meters.some(m => m.tick > selected.start && m.tick < Math.min(selected.end, selected.start + durationTicks))) {
    throw new Error('This exercise crosses a time-signature change. Select a shorter range or another section.');
  }
  // Short style sections repeat to fill the requested exercise length.
  let backing = [];
  for (let repeat = 0; repeat * available < durationTicks; repeat++) {
    for (const source of style.notes) {
      if (source.tick < selected.start || source.tick >= selected.end) continue;
      const tick = source.tick - selected.start + repeat * available;
      if (tick >= durationTicks) continue;
      backing.push({ ...source, tick, duration: Math.min(source.duration, selected.end - source.tick, durationTicks - tick), part: partOf(source) });
    }
  }
  if (harmony !== null) {
    if (!Array.isArray(harmony) || harmony.length !== bars || harmony.some(chord =>
      !Number.isInteger(chord.root) || chord.root < 0 || chord.root > 11 ||
      !Array.isArray(chord.intervals) || chord.intervals.length !== 7 ||
      chord.intervals.some(interval => !Number.isInteger(interval) || interval < 0 || interval > 11))) {
      throw new Error('Random harmony must contain one valid diatonic chord per exercise bar.');
    }
    const missingPolicy = style.casm?.length && backing.find(note => note.part !== 'drums' && !note.yamaha);
    if (missingPolicy) throw new Error(`Missing Yamaha CASM policy for source channel ${missingPolicy.channel + 1} in ${selected.name}. Restore harmony or select another section.`);
    backing = reharmonize(backing, harmony, barTicks, style.ppq, meter.denominator);
  }
  const ranked = [];
  const chords = [];
  const voices = new Map();
  const hasPolicies = backing.some(note => note.yamaha);
  const changes = harmony ? harmony.map((chord, bar) => ({ tick: bar * barTicks, chord })) : hasPolicies ? [] : harmonyChanges(backing);
  for (let bar = 0; bar < bars; bar++) {
    const start = bar * barTicks;
    const inBar = backing.filter(n => n.tick >= start && n.tick < start + barTicks);
    const contextHarmony = inBar.filter(n => n.part === 'chords');
    const policy = inBar.find(note => note.yamaha && (!selectedTrack || trackIdOf(note) === trackId))?.yamaha ??
      inBar.find(note => note.yamaha && note.part === 'bass')?.yamaha ??
      inBar.find(note => note.yamaha)?.yamaha;
    const chord = changes.filter(change => change.tick <= start).at(-1)?.chord ??
      changes.find(change => change.tick < start + barTicks && change.tick >= start)?.chord ??
      (policy ? sourceHarmony(policy) : inferChord(contextHarmony));
    chords.push(chord?.name ?? '');
    const bass = inBar.filter(n => n.part === 'bass');
    const fallbackRoot = chord?.root ??
      (bass.find(n => onMainBeat(n.tick, style.ppq, meter.denominator)) ?? bass[0])?.pitch % 12;
    const practiceNotes = selectedTrack ? inBar.filter(n => trackIdOf(n) === trackId) : inBar;
    const candidates = practiceNotes.filter(note => focus === 'full' || note.part === focus);
    ranked.push(...rankBarNotes(candidates, {
      start, ppq: style.ppq, meter, sourceType: style.sourceType, voices,
      rootAt: note => changes.filter(change => change.tick <= note.tick).at(-1)?.chord.root ??
        note.yamaha?.sourceRoot ?? fallbackRoot,
    }));
  }
  const target = selectLevelNotes(ranked, level);
  target.sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
  const selectedParts = focus === 'full' ? ['drums', 'bass', 'chords'] : [focus];
  const markedTarget = target.map(n => ({ ...n, isTarget: true }));
  return {
    target: markedTarget, backing: backing.filter(n => selectedTrack ? trackIdOf(n) !== trackId : !selectedParts.includes(n.part)),
    groups: groupNotes(markedTarget), chords, barTicks, durationTicks, meter, bars, ppq: style.ppq,
    level, maxLevel: LAYERS[focus].length, focus, trackId,
    sectionIndex: section, sectionName: selected.name, randomized: harmony !== null,
  };
}

export function buildStylePreview(style) {
  const section = Math.max(0, style.sections.findIndex(section => /^Main A$/i.test(section.name)));
  const harmony = [
    { root: 0, name: 'C', intervals: [0, 2, 4, 5, 7, 9, 11] },
    { root: 7, name: 'G', intervals: [0, 2, 4, 5, 7, 9, 10] },
    { root: 9, name: 'Am', minor: true, intervals: [0, 2, 3, 5, 7, 8, 10] },
    { root: 5, name: 'F', intervals: [0, 2, 4, 6, 7, 9, 11] },
  ];
  return buildExercise(style, { section, bars: 4, focus: 'full', level: 4, harmony });
}

export function groupNotes(notes) {
  const groups = new Map();
  for (const note of notes) {
    if (!groups.has(note.tick)) groups.set(note.tick, { tick: note.tick, notes: [], pitches: [] });
    const group = groups.get(note.tick);
    group.notes.push(note);
    if (!group.pitches.includes(note.pitch)) group.pitches.push(note.pitch);
  }
  return [...groups.values()].sort((a, b) => a.tick - b.tick);
}

export function memoryBarHidden(exercise, tick) {
  return Boolean(exercise?.memoryActive && tick >= (exercise.bars - exercise.hiddenBars) * exercise.barTicks);
}

export function practiceExercise(exercise, { bar = null, bpm, normalBpm, speed = 100, memoryActive = false, hiddenBars = 0 }) {
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 240 || !Number.isFinite(speed) || speed < 25 || speed > 125) {
    throw new Error('Choose a tempo from 30 to 240 BPM and a practice speed from 25% to 125%.');
  }
  if (bar !== null && (!Number.isInteger(bar) || bar < 0 || bar >= exercise.bars)) {
    throw new Error('Choose a bar within the current pattern.');
  }
  const playbackBpm = bpm * speed / 100;
  const practiceOnly = bar !== null || speed < 100 || bpm < normalBpm;
  const nextSpeed = bar === null && bpm >= normalBpm ? ({ 50: 75, 75: 100 }[speed] ?? null) : null;
  const previousSpeed = bar === null && bpm >= normalBpm ? ({ 125: 100, 100: 75, 75: 50 }[speed] ?? null) : null;
  const memory = memoryActive && !practiceOnly && exercise.level === exercise.maxLevel;
  if (bar === null) return {
    ...exercise, playbackBpm, practiceOnly, practiceSpeed: speed, nextSpeed, previousSpeed,
    memoryActive: memory, hiddenBars: memory ? Math.min(exercise.bars, Math.max(0, hiddenBars)) : 0,
  };
  const start = bar * exercise.barTicks;
  const end = start + exercise.barTicks;
  const slice = notes => notes.flatMap(n => {
    if (n.tick >= end || n.tick + n.duration <= start) return [];
    const priorChanges = n.pitchChanges?.filter(change => change.tick < start) ?? [];
    if (priorChanges.at(-1)?.action === 'stop') return [];
    const activePitch = priorChanges.at(-1)?.pitch ?? n.pitch;
    return [{
      ...n, pitch: activePitch, tick: Math.max(0, n.tick - start),
      duration: Math.min(end, n.tick + n.duration) - Math.max(start, n.tick),
      pitchChanges: n.pitchChanges?.filter(change => change.tick >= start && change.tick < end)
        .map(change => ({ ...change, tick: change.tick - start })),
    }];
  });
  const target = slice(exercise.target);
  return {
    ...exercise, target, backing: slice(exercise.backing), groups: groupNotes(target),
    chords: [exercise.chords[bar]], bars: 1, durationTicks: exercise.barTicks,
    sourceBar: bar + 1, playbackBpm, practiceOnly, practiceSpeed: speed, nextSpeed, previousSpeed,
  };
}

export const TIMING_TOLERANCE_MS = 100;

export function inputFeedback(expected, pitch, time, tolerance = TIMING_TOLERANCE_MS) {
  const samePitch = expected.filter(n => n.pitch === pitch);
  const available = samePitch.filter(n => !n.hit);
  const nearest = notes => notes.reduce((best, note) =>
    !best || Math.abs(note.time - time) < Math.abs(best.time - time) ? note : best, null);
  const match = nearest(available.filter(n => Math.abs(n.time - time) <= tolerance + 1e-7));
  const duplicate = nearest(samePitch.filter(n => n.hit && Math.abs(n.time - time) <= tolerance + 1e-7));
  const reference = match ?? duplicate ?? nearest(available.length ? available : samePitch);
  const closestTime = nearest(expected)?.time;
  return {
    reason: match ? 'hit' : duplicate ? 'duplicate' : samePitch.length ? 'timing' : 'pitch',
    offsetMs: reference ? time - reference.time : null,
    expectedPitches: closestTime === undefined ? [] :
      [...new Set(expected.filter(n => n.time === closestTime).map(n => n.pitch))],
  };
}

// Median offset of correct-pitch presses; a steady value reveals uncompensated audio delay.
export function medianTimingOffset(inputs, minimum = 4) {
  const offsets = inputs.filter(input => ['hit', 'timing', 'duplicate'].includes(input.feedback?.reason) && Number.isFinite(input.feedback.offsetMs))
    .map(input => input.feedback.offsetMs).sort((a, b) => a - b);
  if (offsets.length < minimum) return null;
  const middle = Math.floor(offsets.length / 2);
  return offsets.length % 2 ? offsets[middle] : (offsets[middle - 1] + offsets[middle]) / 2;
}

export function targetGroupAt(groups, tick, toleranceTicks = 0) {
  const near = groups.filter(g => Math.abs(g.tick - tick) <= toleranceTicks);
  return near.reduce((best, group) => !best || Math.abs(group.tick - tick) < Math.abs(best.tick - tick) ? group : best, null)
    ?? groups.find(g => g.tick >= tick) ?? groups.at(-1) ?? null;
}

export class LoopScore {
  constructor(groups, millisecondsPerTick, startTime, tolerance = null, ppq = 480) {
    this.expected = groups.flatMap(g => g.pitches.map(pitch => ({
      pitch, time: startTime + g.tick * millisecondsPerTick, hit: false,
    })));
    if (tolerance === null || tolerance === undefined) {
      this.perfectTolerance = (ppq / 8) * millisecondsPerTick;
      this.halfTolerance = (ppq / 4) * millisecondsPerTick;
    } else if (typeof tolerance === 'number') {
      this.perfectTolerance = tolerance / 2;
      this.halfTolerance = tolerance;
    } else {
      this.perfectTolerance = tolerance.perfect ?? tolerance.half / 2;
      this.halfTolerance = tolerance.half ?? tolerance.perfect * 2;
    }
    this.tolerance = this.halfTolerance;
    this.extra = 0;
    this.inputs = [];
  }
  input(pitch, time) {
    const candidates = this.expected.filter(n => !n.hit && n.pitch === pitch && Math.abs(n.time - time) <= this.halfTolerance + 1e-7);
    const closest = candidates.sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))[0];
    const offsetMs = closest ? time - closest.time : null;
    const absOffset = closest ? Math.abs(offsetMs) : Infinity;
    const credit = closest ? (absOffset <= this.perfectTolerance + 1e-7 ? 1 : 0.5) : 0;
    this.inputs.push({
      pitch, time, matched: Boolean(closest), credit, offsetMs,
      feedback: inputFeedback(this.expected, pitch, time, this.halfTolerance),
    });
    if (!closest) { this.extra++; return false; }
    closest.hit = true;
    closest.credit = credit;
    return true;
  }
  result() {
    const hits = this.expected.filter(n => n.hit).length;
    const points = this.expected.reduce((sum, n) => sum + (n.hit ? (n.credit ?? 1) : 0), 0);
    const total = this.expected.length;
    return { hits, total, extra: this.extra, score: total ? 100 * points / (total + this.extra) : 0 };
  }
}

export const QUALIFYING_SCORE = 80;

export class Progression {
  constructor(maxLevel, requiredStreak = 3) {
    this.level = 1;
    this.maxLevel = maxLevel;
    this.requiredStreak = requiredStreak;
    this.memoryActive = false;
    this.hiddenBars = 0;
    this.scores = [];
    this.qualifyingScores = [];
  }
  get streak() {
    return this.qualifyingScores.length;
  }
  set streak(val) {
    if (val === 0) {
      this.scores = [];
      this.qualifyingScores = [];
    }
  }
  get average() {
    return this.scores.length ? this.scores.reduce((a, b) => a + b, 0) / this.scores.length : 0;
  }
  selectLevel(level) {
    if (!Number.isInteger(level) || level < 1 || level > this.maxLevel) throw new Error('Select a level within this track’s density range.');
    this.level = level;
    this.memoryActive = false;
    this.hiddenBars = 0;
    this.streak = 0;
  }
  submitExercise(score, exercise) {
    if (exercise.level === this.level && exercise.memoryActive && !exercise.practiceOnly) {
      this.streak = 0;
      this.memoryActive = true;
      if (score < QUALIFYING_SCORE) {
        this.hiddenBars = Math.max(0, exercise.hiddenBars - 1);
        return { hiddenBars: this.hiddenBars, memoryRestored: true };
      }
      if (exercise.hiddenBars < exercise.bars) {
        this.hiddenBars = exercise.hiddenBars + 1;
        return { hiddenBars: this.hiddenBars };
      }
      this.hiddenBars = exercise.bars;
      return exercise.practiceSpeed === 100 ?
        { hiddenBars: this.hiddenBars, nextSpeed: 125, memoryMastered: true } :
        { hiddenBars: this.hiddenBars, memoryMastered: true, bonusMemoryMastered: true };
    }
    const nextSpeed = exercise.nextSpeed;
    if (this.submit(score, exercise.level, nextSpeed != null || !exercise.practiceOnly, nextSpeed == null)) {
      if (nextSpeed == null && exercise.level === this.maxLevel) {
        this.memoryActive = true;
        this.hiddenBars = 1;
        return { level: this.level, memoryStarted: true, hiddenBars: 1 };
      }
      return nextSpeed != null ? { nextSpeed } : { level: this.level };
    }
    if (exercise.level === this.level && exercise.previousSpeed != null &&
      this.scores.length >= this.requiredStreak && this.average < 60) {
      this.streak = 0;
      return { nextSpeed: exercise.previousSpeed, slowedDown: true };
    }
    return null;
  }
  submit(score, level = this.level, eligible = true, advanceLevel = true) {
    if (!eligible) { this.streak = 0; return false; }
    if (level !== this.level) return false;
    this.scores.push(score);
    if (this.scores.length > this.requiredStreak) this.scores.shift();
    if (score >= QUALIFYING_SCORE) this.qualifyingScores.push(score);
    if (this.qualifyingScores.length >= this.requiredStreak) {
      if (advanceLevel && this.level < this.maxLevel) this.level++;
      this.streak = 0;
      return true;
    }
    return false;
  }
}
import { sourceHarmony, transposeYamaha } from './yamaha.js';
