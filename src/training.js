export const LAYERS = {
  full: ['Kicks + on-beat roots', 'Add snares + off-beat roots', 'Add on-beat hi-hats + other on-beat notes', 'All source notes'],
  drums: ['All kick notes', 'Add all snare / cross-stick notes', 'Add on-beat hi-hat notes', 'Add offbeat hi-hats + all percussion / fills'],
  bass: ['Root notes on the main beats', 'Add root notes off the beat', 'Add other notes on the main beats', 'All source bass notes'],
  chords: ['Chord roots on the main beats', 'Add chord roots off the beat', 'Add other chord notes on the main beats', 'All source chord notes'],
};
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
        id, part, channel: note.channel, track: note.track,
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

function pitchedNoteTier(note, root, ppq, denominator) {
  const onBeat = onMainBeat(note.tick, ppq, denominator);
  const isRoot = root !== undefined && note.pitch % 12 === root;
  if (isRoot && onBeat) return 1;
  if (isRoot) return 2;
  if (onBeat) return 3;
  return 4;
}

function compareExerciseNotes(a, b, ppq, denominator) {
  if (a.tier !== b.tier) return a.tier - b.tier;
  const beatTicks = ppq * 4 / denominator;
  const aDist = Math.min(a.tick % beatTicks, beatTicks - (a.tick % beatTicks)) / beatTicks;
  const bDist = Math.min(b.tick % beatTicks, beatTicks - (b.tick % beatTicks)) / beatTicks;
  if (Math.abs(aDist - bDist) > 0.01) return aDist - bDist;
  const aInst = a.part === 'bass' ? 0 : 1;
  const bInst = b.part === 'bass' ? 0 : 1;
  if (aInst !== bInst) return aInst - bInst;
  if (a.tick !== b.tick) return a.tick - b.tick;
  if ((b.velocity ?? 100) !== (a.velocity ?? 100)) return (b.velocity ?? 100) - (a.velocity ?? 100);
  return a.pitch - b.pitch;
}

function barLevelQuotas(barNotes) {
  const total = barNotes.length;
  if (total === 0) return [0, 0, 0, 0];
  const rootsOnBeat = barNotes.filter(note => note.tier <= 1).length;
  const allRoots = barNotes.filter(note => note.tier <= 2).length;
  const allOnBeat = barNotes.filter(note => note.tier <= 3).length;

  let first = Math.max(rootsOnBeat, 1);
  if (rootsOnBeat === 0) first = Math.max(1, Math.ceil(total * .25));
  if (total >= 2 && first >= total) first = Math.min(total - 1, Math.max(1, Math.ceil(total * .25)));
  first = Math.min(total, first);

  const minimumSecond = total >= 2 ? Math.max(first + (total > first ? 1 : 0), 2) : first;
  let second = Math.max(allRoots, minimumSecond);
  if (allRoots <= first) second = Math.max(minimumSecond, Math.ceil(total * .50));
  if (total >= 3 && second >= total) second = Math.min(total - 1, Math.max(minimumSecond, Math.ceil(total * .50)));
  second = Math.min(total, Math.max(first, second));

  const minimumThird = total >= 3 ? Math.max(second + (total > second ? 1 : 0), 3) : second;
  let third = Math.max(allOnBeat, minimumThird);
  if (allOnBeat <= second) third = Math.max(minimumThird, Math.ceil(total * .75));
  if (total >= 4 && third >= total) third = Math.min(total - 1, Math.max(minimumThird, Math.ceil(total * .75)));
  third = Math.min(total, Math.max(second, third));

  return [first, second, third, total];
}

function drumLayer(n, level, ppq, meter) {
  if (level === 4) return true;
  if ([33, 35, 36].includes(n.pitch)) return true;
  if (level >= 2 && [31, 37, 38, 40].includes(n.pitch)) return true;
  const compound = meter.denominator === 8 && meter.numerator > 3 && meter.numerator % 3 === 0;
  const pulseTicks = ppq * 4 / meter.denominator * (compound ? 3 : 1);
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
  const target = [];
  const chords = [];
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
    if (level === 4) {
      target.push(...candidates);
    } else {
      target.push(...candidates.filter(note => note.part === 'drums' &&
        drumLayer(note, level, style.ppq, meter)));
      const candidatesWithTier = candidates.filter(note => note.part !== 'drums').map(note => {
        const root = changes.filter(change => change.tick <= note.tick).at(-1)?.chord.root ?? note.yamaha?.sourceRoot ?? fallbackRoot;
        return { ...note, tier: pitchedNoteTier(note, root, style.ppq, meter.denominator) };
      });
      candidatesWithTier.sort((a, b) => compareExerciseNotes(a, b, style.ppq, meter.denominator));
      const quotas = barLevelQuotas(candidatesWithTier);
      const count = quotas[level - 1];
      target.push(...candidatesWithTier.slice(0, count).map(({ tier, ...note }) => note));
    }
  }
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
