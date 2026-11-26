import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseCasm, sourceHarmony, transposeYamaha } from '../src/yamaha.js';
import { parseMidi } from '../src/midi.js';
import { buildExercise, diatonicChord, pitchName, practiceExercise, LoopScore } from '../src/training.js';

const chunk = (tag, data) => {
  const header = Buffer.alloc(8);
  header.write(tag);
  header.writeUInt32BE(data.length, 4);
  return Buffer.concat([header, Buffer.from(data)]);
};
function ctab(channel, { destination = channel, root = 0, chord = 2, ntr = 0, ntt = 3, highKey = 11, low = 0, high = 127 } = {}) {
  const data = Buffer.alloc(27);
  data[0] = channel;
  data.write('Part    ', 1);
  data[9] = destination;
  data.set([root, chord, ntr, ntt, highKey, low, high, 1, 0], 18);
  return chunk('Ctab', data);
}
const casm = children => chunk('CASM', chunk('CSEG', Buffer.concat(children)));
const sectionNames = names => chunk('Sdec', Buffer.from(names));
const ctb2 = (channel, ntt) => {
  const data = Buffer.alloc(40);
  data[0] = channel; data[9] = channel; data[19] = 2;
  data[20] = 0; data[21] = 127;
  data.set([0, ntt, 11, 0, 127, 1], 22);
  data.set([0, ntt, 11, 0, 127, 1], 28);
  data.set([0, ntt, 11, 0, 127, 1], 34);
  return chunk('Ctb2', data);
};
const am7 = diatonicChord('C', 5);
const majorKeys = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const majorIntervals = [0, 2, 4, 5, 7, 9, 11];

test('Chord NTT voices honor triad, ninth and sus4 colors for Root Trans and Root Fixed', () => {
  for (const ntr of [0, 1]) {
    const policy = parseCasm(casm([ctab(11, { ntr, ntt: 2 })]), 0)[0].channels[11];
    for (const [kind, expected] of [
      ['triad', [0, 4, 7]], ['seventh', [0, 4, 7, 11]],
      ['ninth', [0, 2, 4, 11]], ['sus4', [0, 5, 7]],
    ]) {
      const chord = diatonicChord('C', 0, kind);
      const pitches = [60, 64, 67, 71].map(pitch => transposeYamaha({ pitch, yamaha: policy }, chord));
      assert.deepEqual([...new Set(pitches.map(pitch => pitch % 12))].sort((a, b) => a - b), expected, `${ntr} / ${kind}`);
    }
  }
});

test('CASM source root/chord, channel routing and NTR/NTT use documented offsets', () => {
  const bytes = casm([sectionNames('Main A,Main B'), ctab(3, { destination: 10, root: 2, chord: 10, ntr: 1, ntt: 2, highKey: 7, low: 28, high: 60 })]);
  const [group] = parseCasm(bytes, 0);
  assert.deepEqual(group.sections, ['Main A', 'Main B']);
  const policy = group.channels[3];
  assert.equal(policy.destination, 10);
  assert.equal(sourceHarmony(policy).name, 'Dm7');
  assert.deepEqual(policy.ranges[0], { ntr: 1, ntt: 'Chord', bassOn: false, highKey: 7, lowLimit: 28, highLimit: 60, rtr: 1 });
  assert.throws(() => parseCasm(bytes.subarray(0, bytes.length - 1), 0), /Truncated/);
});
test('Cntt overrides and Ctb2 pitch ranges are decoded independently', () => {
  const [legacy] = parseCasm(casm([sectionNames('Main A'), ctab(10), chunk('Cntt', [10, 0x87])]), 0);
  assert.equal(legacy.channels[10].ranges[0].ntt, 'Natural Minor');
  assert.equal(legacy.channels[10].ranges[0].bassOn, true);
  const data = Buffer.alloc(40);
  data[0] = 13; data[9] = 13; data[19] = 2;
  data[20] = 48; data[21] = 72;
  data.set([1, 0, 11, 0, 127, 0], 22);
  data.set([1, 2, 11, 0, 127, 1], 28);
  data.set([0, 0x81, 11, 0, 127, 3], 34);
  const [modern] = parseCasm(casm([sectionNames('Main B'), chunk('Ctb2', data)]), 0);
  const policy = modern.channels[13];
  assert.equal(transposeYamaha({ pitch: 36, yamaha: policy }, am7), 36);
  assert.equal(transposeYamaha({ pitch: 60, yamaha: policy }, am7), 60);
  assert.equal(transposeYamaha({ pitch: 76, yamaha: policy }, am7), 84);
  assert.equal(policy.ranges[2].bassOn, true);
});
test('Root Trans Bass and Melody adapt source degrees to destination harmony', () => {
  for (const ntt of [1, 3]) {
    const [group] = parseCasm(casm([sectionNames('Main A'), ctab(10, { ntt })]), 0);
    const policy = group.channels[10];
    assert.deepEqual([24, 28, 31, 33].map(pitch => transposeYamaha({ pitch, yamaha: policy }, am7)), [33, 36, 40, 41]);
    const fmaj7 = diatonicChord('C', 3);
    assert.deepEqual([48, 52, 55, 57].map(pitch => transposeYamaha({ pitch, yamaha: policy }, fmaj7)), [53, 57, 60, 62]);
    const source = sourceHarmony(policy);
    assert.deepEqual([24, 25, 28, 31, 33, 35, 36].map(pitch => transposeYamaha({ pitch, yamaha: policy }, source)),
      [24, 25, 28, 31, 33, 35, 36]);
  }
});
test('Bass and Melody follow every C-major mode, including sevenths and diminished fifths', () => {
  const expected = [
    [48, 50, 52, 53, 55, 57, 59],
    [50, 52, 53, 55, 57, 59, 60],
    [52, 53, 55, 57, 59, 60, 62],
    [53, 55, 57, 59, 60, 62, 64],
    [55, 57, 59, 60, 62, 64, 65],
    [57, 59, 60, 62, 64, 65, 67],
    [59, 60, 62, 64, 65, 67, 69],
  ];
  for (const ntt of [1, 3]) {
    const policy = parseCasm(casm([ctab(10, { ntt })]), 0)[0].channels[10];
    for (const [degree, pitches] of expected.entries()) {
      const destination = diatonicChord('C', degree);
      assert.deepEqual([48, 50, 52, 53, 55, 57, 59].map(pitch =>
        transposeYamaha({ pitch, yamaha: policy }, destination)), pitches, destination.name);
    }
  }
});
test('Bass and Melody convert non-C minor sources back to major and retain chromatic offsets', () => {
  const cmaj7 = diatonicChord('C', 0);
  for (const ntt of [1, 3]) {
    const policy = parseCasm(casm([ctab(10, { root: 2, chord: 10, ntt })]), 0)[0].channels[10];
    assert.deepEqual([38, 40, 41, 43, 45, 46, 48, 50].map(pitch =>
      transposeYamaha({ pitch, yamaha: policy }, cmaj7)), [48, 50, 52, 53, 55, 57, 59, 60]);
    const major = parseCasm(casm([ctab(10, { ntt })]), 0)[0].channels[10];
    assert.equal(transposeYamaha({ pitch: 49, yamaha: major }, am7), 58);
  }
});
test('Bass and Melody degree conversion respects Root Fixed, High Key and octave limits', () => {
  for (const ntt of [1, 3]) {
    const policy = parseCasm(casm([ctab(10, { ntt, ntr: 1 })]), 0)[0].channels[10];
    assert.deepEqual([48, 52, 55, 57].map(pitch =>
      transposeYamaha({ pitch, yamaha: policy }, am7)), [45, 48, 52, 53]);
    const limited = parseCasm(casm([ctab(10, { ntt, highKey: 5, low: 36, high: 60 })]), 0)[0].channels[10];
    assert.deepEqual([24, 28, 31, 33].map(pitch =>
      transposeYamaha({ pitch, yamaha: limited }, am7)), [45, 36, 40, 41]);
  }
});
test('Bass and Melody preserve authored chromatic offsets over every chord in all 12 major keys', () => {
  for (const ntt of [1, 3]) {
    const policy = parseCasm(casm([ctab(10, { ntt })]), 0)[0].channels[10];
    const chromaticNotes = [
      { pitch: 25, degree: 0 }, { pitch: 27, degree: 1 }, { pitch: 30, degree: 3 },
      { pitch: 32, degree: 4 }, { pitch: 34, degree: 5 },
    ];
    for (const [tonic, key] of majorKeys.entries()) {
      for (let degree = 0; degree < 7; degree++) {
        const chord = diatonicChord(key, degree);
        for (const note of chromaticNotes) {
          const expected = (tonic + majorIntervals[(degree + note.degree) % 7] + 1) % 12;
          const actual = transposeYamaha({ pitch: note.pitch, yamaha: policy }, chord);
          assert.equal(actual % 12, expected,
            `${key} / ${chord.name} / ${policy.ranges[0].ntt}: chromatic ${pitchName(note.pitch)}`);
        }
      }
    }
  }
});
test('Root Fixed Chord keeps piano register, drums and bypass stay unchanged', () => {
  const [group] = parseCasm(casm([sectionNames('Main A'), ctab(13, { ntr: 1, ntt: 2 }), ctab(12, { ntr: 1, ntt: 1 }),
    ctab(11, { ntr: 1, ntt: 3 }),
    ctab(9), ctab(15, { ntt: 0 })]), 0);
  const fmaj7 = diatonicChord('C', 3);
  assert.deepEqual([60, 64, 67].map(pitch => transposeYamaha({ pitch, yamaha: group.channels[13] }, fmaj7)), [60, 64, 69]);
  const g = diatonicChord('C', 4);
  assert.deepEqual([48, 52, 55].map(pitch => transposeYamaha({ pitch, yamaha: group.channels[12] }, g)), [43, 47, 50]);
  assert.deepEqual([48, 52, 55].map(pitch => transposeYamaha({ pitch, yamaha: group.channels[11] }, g)), [43, 47, 50]);
  for (const pitch of [33, 36, 37, 42]) assert.equal(transposeYamaha({ pitch, yamaha: group.channels[9] }, am7), pitch);
  assert.equal(transposeYamaha({ pitch: 60, yamaha: group.channels[15] }, am7), 60);
});
test('High Key folds by destination root and limits move by octaves, not clamping pitch classes', () => {
  const [group] = parseCasm(casm([sectionNames('Main A'), ctab(10, { highKey: 5, low: 36, high: 60 })]), 0);
  const f = diatonicChord('C', 3);
  const g = diatonicChord('C', 4);
  assert.equal(transposeYamaha({ pitch: 48, yamaha: group.channels[10] }, f), 53);
  assert.equal(transposeYamaha({ pitch: 48, yamaha: group.channels[10] }, g), 43);
  assert.equal(transposeYamaha({ pitch: 24, yamaha: group.channels[10] }, f), 41);
  const guitar = structuredClone(group.channels[10]);
  guitar.ranges[0].ntr = 2;
  const guitarPitch = transposeYamaha({ pitch: 60, yamaha: guitar }, f);
  assert.ok(f.chordIntervals.includes((guitarPitch - f.root + 12) % 12));
});
test('source chord metadata preserves suspended, altered and non-tertian chord tones', () => {
  const expected = new Map([
    [0, [0, 4, 7]], [1, [0, 4, 7, 9]], [2, [0, 4, 7, 11]],
    [3, [0, 4, 6, 7, 11]], [4, [0, 2, 4, 7]], [5, [0, 2, 4, 7, 11]],
    [6, [0, 2, 4, 7, 9]], [7, [0, 4, 8]], [8, [0, 3, 7]],
    [9, [0, 3, 7, 9]], [10, [0, 3, 7, 10]], [11, [0, 3, 6, 10]],
    [12, [0, 2, 3, 7]], [13, [0, 2, 3, 7, 10]], [14, [0, 2, 3, 5, 7, 10]],
    [15, [0, 3, 7, 11]], [16, [0, 2, 3, 7, 11]], [17, [0, 3, 6]],
    [18, [0, 3, 6, 9]], [19, [0, 4, 7, 10]], [20, [0, 5, 7, 10]],
    [21, [0, 4, 6, 10]], [22, [0, 2, 4, 7, 10]], [23, [0, 4, 6, 7, 10]],
    [24, [0, 2, 4, 7, 9, 10]], [25, [0, 1, 4, 7, 10]], [26, [0, 4, 7, 8, 10]],
    [27, [0, 3, 4, 7, 10]], [28, [0, 4, 8, 11]], [29, [0, 4, 8, 10]],
    [30, [0]], [31, [0, 7]], [32, [0, 5, 7]], [33, [0, 2, 7]], [34, []],
  ]);
  for (const [type, intervals] of expected) {
    assert.deepEqual(sourceHarmony({ sourceRoot: 0, sourceChord: type }).chordIntervals, intervals, `source chord ${type}`);
  }
});
test('minor-family NTTs preserve their documented alteration degrees', () => {
  const notes = [60, 64, 69, 71];
  const destination = am7;
  const expected = [
    ['Melodic Minor', [69, 72, 78, 80]],
    ['Melodic Minor 5th Var.', [69, 72, 78, 80]],
    ['Harmonic Minor', [69, 72, 77, 80]],
    ['Harmonic Minor 5th Var.', [69, 72, 77, 80]],
    ['Natural Minor', [69, 72, 77, 79]],
    ['Natural Minor 5th Var.', [69, 72, 77, 79]],
    ['Dorian', [69, 72, 78, 79]],
    ['Dorian 5th Var.', [69, 72, 78, 79]],
  ];
  for (const [index, [ntt, pitches]] of expected.entries()) {
    const policy = parseCasm(casm([sectionNames('Main A'), ctb2(10, index + 3)]), 0)[0].channels[10];
    assert.deepEqual(notes.map(pitch => transposeYamaha({ pitch, yamaha: policy }, destination)), pitches, ntt);
  }
  const rootFixed = parseCasm(casm([sectionNames('Main A'), ctb2(10, 3)]), 0)[0].channels[10];
  rootFixed.ranges[1].ntr = 1;
  const rootTrans = structuredClone(rootFixed);
  rootTrans.ranges[1].ntr = 0;
  const rootFixedPitches = notes.map(pitch => transposeYamaha({ pitch, yamaha: rootFixed }, destination));
  const rootTransPitches = notes.map(pitch => transposeYamaha({ pitch, yamaha: rootTrans }, destination));
  assert.deepEqual(rootFixedPitches.map(pitch => pitch % 12), rootTransPitches.map(pitch => pitch % 12));
  assert.ok(rootFixedPitches.every((pitch, index) => Math.abs(pitch - notes[index]) <= 6));
  const augmented = { root: 5, minor: false, intervals: [0, 2, 4, 5, 8, 9, 11], chordIntervals: [0, 4, 8] };
  const melodic = parseCasm(casm([sectionNames('Main A'), ctb2(10, 3)]), 0)[0].channels[10];
  const fifthVariation = parseCasm(casm([sectionNames('Main A'), ctb2(10, 4)]), 0)[0].channels[10];
  assert.equal(transposeYamaha({ pitch: 67, yamaha: melodic }, augmented), 72);
  assert.equal(transposeYamaha({ pitch: 67, yamaha: fifthVariation }, augmented), 73);
});
test('trainer replaces pitch-shift RTR with new playable attacks and preserves root-only mapping', () => {
  const fmaj7 = diatonicChord('C', 3);
  const policy = {
    channel: 3, destination: 3, name: 'Part', sourceRoot: 0, sourceChord: 2, format: 'Ctb2',
    lowBoundary: 0, highBoundary: 127,
    ranges: [{ ntr: 0, ntt: 'Melodic Minor', bassOn: false, highKey: 11, lowLimit: 0, highLimit: 127, rtr: 1 }],
  };
  const style = {
    ppq: 96, key: 'C', meters: [], tempos: [], casm: [{}],
    sections: [{ name: 'Main A', start: 0, end: 768 }],
    notes: [{ tick: 0, pitch: 60, duration: 500, channel: 3, track: 0, program: 0, bank: 0, velocity: 90, yamaha: policy }],
  };
  const exercise = buildExercise(style, { trackId: '0:3', bars: 2, level: 4, harmony: [am7, fmaj7] });
  assert.deepEqual(exercise.target.map(({ tick, pitch, duration, pitchChanges }) => ({ tick, pitch, duration, pitchChanges })), [
    { tick: 0, pitch: 69, duration: 384, pitchChanges: [] },
    { tick: 384, pitch: 65, duration: 116, pitchChanges: [] },
  ]);
  assert.deepEqual(exercise.groups.map(({ tick, pitches }) => ({ tick, pitches })), [
    { tick: 0, pitches: [69] }, { tick: 384, pitches: [65] },
  ]);
  const score = new LoopScore(exercise.groups, 1, 0);
  score.input(69, 0);
  assert.ok(score.result().score < 100);
  score.input(65, 384);
  assert.equal(score.result().score, 100);
  const practice = practiceExercise(exercise, { bar: 1, bpm: 120, normalBpm: 120 });
  assert.deepEqual(practice.target.map(({ tick, pitch, duration }) => ({ tick, pitch, duration })),
    [{ tick: 0, pitch: 65, duration: 116 }]);
  assert.equal(style.notes[0].duration, 500);
  const rootPolicy = structuredClone(policy);
  rootPolicy.ranges[0].rtr = 2;
  style.notes[0].yamaha = rootPolicy;
  style.notes[0].pitch = 64;
  const rootShift = buildExercise(style, { trackId: '0:3', bars: 2, level: 4, harmony: [am7, fmaj7] });
  assert.equal(rootShift.target[1].pitch % 12, fmaj7.root);
  const unchanged = buildExercise(style, { trackId: '0:3', bars: 2, level: 4, harmony: [am7, am7] });
  assert.equal(unchanged.target.length, 1);
  assert.equal(unchanged.target[0].duration, 500);
});
test('pitch-shift replacement holds common tones and retransposes the original note at each change', () => {
  const policy = {
    destination: 13, name: 'Pad', sourceRoot: 0, sourceChord: 2,
    ranges: [{ ntr: 1, ntt: 'Chord', highKey: 7, lowLimit: 0, highLimit: 127, rtr: 1 }],
  };
  const style = {
    ppq: 96, key: 'C', meters: [], tempos: [], casm: [{}],
    sections: [{ name: 'Main A', start: 0, end: 1152 }],
    notes: [59, 64].map(pitch => ({ tick: 0, pitch, duration: 1000, channel: 13, track: 0,
      program: 48, bank: 0, velocity: 90, yamaha: policy })),
  };
  const dm = diatonicChord('C', 1, 'seventh');
  const am = diatonicChord('C', 5, 'seventh');
  const exercise = buildExercise(style, { trackId: '0:13', bars: 3, level: 4, harmony: [dm, am, dm] });
  assert.deepEqual(exercise.target.map(({ tick, pitch, duration }) => ({ tick, pitch, duration })), [
    { tick: 0, pitch: 60, duration: 1000 },
    { tick: 0, pitch: 65, duration: 384 },
    { tick: 384, pitch: 64, duration: 384 },
    { tick: 768, pitch: 65, duration: 232 },
  ]);
  assert.deepEqual(exercise.groups.map(group => group.pitches), [[60, 65], [64], [65]]);
  const backing = buildExercise(style, { bars: 3, focus: 'bass', level: 4, harmony: [dm, am, dm] });
  assert.deepEqual(backing.backing, exercise.target.map(({ isTarget, ...note }) => note));
});
test('RTR stop and retrigger modes remain distinct; note generators fail without source data', () => {
  const style = {
    ppq: 96, key: 'C', meters: [], tempos: [], casm: [{}],
    sections: [{ name: 'Main A', start: 0, end: 768 }],
    notes: [],
  };
  const policy = {
    channel: 3, destination: 3, name: 'Part', sourceRoot: 0, sourceChord: 2, format: 'Ctb2',
    lowBoundary: 0, highBoundary: 127,
    ranges: [{ ntr: 0, ntt: 'Melodic Minor', bassOn: false, highKey: 11, lowLimit: 0, highLimit: 127, rtr: 0 }],
  };
  style.notes.push({ tick: 0, pitch: 60, duration: 500, channel: 3, track: 0, program: 0, bank: 0, velocity: 90, yamaha: policy });
  const build = rtr => {
    policy.ranges[0].rtr = rtr;
    return buildExercise(style, { trackId: '0:3', bars: 2, level: 4, harmony: [am7, { root: 5, minor: false,
      intervals: [0, 2, 4, 5, 7, 9, 11], chordIntervals: [0, 4, 7, 11] }] });
  };
  assert.equal(build(0).target[0].pitchChanges[0].action, 'stop');
  assert.equal(build(3).target[0].pitchChanges[0].action, 'retrigger');
  assert.equal(build(4).target[0].pitchChanges[0].pitch % 12, 5);
  assert.throws(() => build(5), /NOTE GENERATOR RTR is not supported/);
});
test('unsupported NTR and malformed source chord metadata fail during CASM parsing', () => {
  const invalidNtr = ctab(10);
  const payload = Buffer.from(invalidNtr.subarray(8));
  payload[20] = 3;
  assert.throws(() => parseCasm(casm([chunk('Ctab', payload)]), 0), /Invalid Yamaha Ctab/);
  const invalidChord = ctab(10);
  const chordPayload = Buffer.from(invalidChord.subarray(8));
  chordPayload[19] = 35;
  assert.throws(() => parseCasm(casm([chunk('Ctab', chordPayload)]), 0), /Invalid Yamaha Ctab/);
});
test('MIDI parser associates section-specific source-channel policies with notes', () => {
  const events = Buffer.from([
    0, 0xff, 6, 6, ...Buffer.from('Main A'),
    0, 0x93, 48, 80, 96, 0x83, 48, 0,
    0, 0xff, 6, 6, ...Buffer.from('Main B'),
    0, 0x93, 50, 80, 96, 0x83, 50, 0, 0, 0xff, 0x2f, 0,
  ]);
  const header = Buffer.from([0, 0, 0, 1, 0, 96]);
  const bytes = Buffer.concat([chunk('MThd', header), chunk('MTrk', events),
    chunk('CASM', Buffer.concat([
      chunk('CSEG', Buffer.concat([sectionNames('Main A'), ctab(3, { destination: 10 })])),
      chunk('CSEG', Buffer.concat([sectionNames('Main B'), ctab(3, { destination: 10, root: 2 })])),
    ])),
  ]);
  const style = parseMidi(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  assert.equal(style.notes[0].yamaha.sourceRoot, 0);
  assert.equal(style.notes[1].yamaha.sourceRoot, 2);
  assert.equal(style.key, 'Unknown');
  assert.deepEqual(buildExercise(style, { trackId: '0:3', bars: 1, level: 1 }).chords, ['Cmaj7']);
  assert.equal(buildExercise(style, { section: 1, trackId: '0:3', bars: 1, level: 1 }).focus, 'bass');
  delete style.notes[0].yamaha;
  assert.throws(() => buildExercise(style, { trackId: '0:3', bars: 1, harmony: [am7] }), /Missing Yamaha CASM policy/);
});

const rockPath = new URL('../public/styles/Pop&Rock/RocknRoll.sty', import.meta.url);
test('RocknRoll all sections: diatonic parts stay in all 12 major keys and Bypass stays authored',
  { skip: !existsSync(rockPath) }, async t => {
    const bytes = readFileSync(rockPath);
    const style = parseMidi(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), 'RocknRoll.sty');
    const before = structuredClone(style);
    const sourceExercises = style.sections.map((_, section) =>
      buildExercise(style, { section, bars: 4, trackId: '0:10', level: 4 }));
    const allNotes = exercise => [...exercise.target, ...exercise.backing];
    const unchangedNotes = notes => notes.map(({ pitchChanges = [], ...note }) => ({ ...note, pitchChanges }));
    const intro = sourceExercises.find(exercise => exercise.sectionName === 'Intro C');
    assert.ok(intro, 'The fixture must include the chromatic Bypass intro.');
    assert.equal(allNotes(intro).filter(note => note.part !== 'drums' && note.pitch % 12 === 6).length, 10);
    const qualities = ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5'];
    for (const [tonic, key] of majorKeys.entries()) {
      await t.test(key, () => {
        const keyPitches = majorIntervals.map(interval => (tonic + interval) % 12);
        const bassPhrases = [];
        let checked = 0;
        let bypassChecked = 0;
        for (let degree = 0; degree < 7; degree++) {
          const chord = diatonicChord(key, degree);
          const expectedChord = [0, 2, 4, 6].map(offset =>
            (majorIntervals[(degree + offset) % 7] - majorIntervals[degree] + 12) % 12);
          assert.equal(chord.root, keyPitches[degree], `${key}: chord root ${degree + 1}`);
          assert.deepEqual(chord.chordIntervals, expectedChord, `${key}: chord tones ${degree + 1}`);
          assert.ok(chord.name.endsWith(qualities[degree]), `${key}: chord quality ${degree + 1}`);
          for (const [section, source] of sourceExercises.entries()) {
            const exercise = buildExercise(style, {
              section, bars: 4, trackId: '0:10', level: 4, harmony: Array(4).fill(chord),
            });
            const notes = allNotes(exercise);
            const sourceNotes = allNotes(source);
            const context = `${key} / ${chord.name} / ${exercise.sectionName}`;
            assert.deepEqual(exercise.chords, Array(4).fill(chord.name), context);
            assert.equal(notes.length, sourceNotes.length, `${context}: preserve source attacks`);
            assert.deepEqual(notes.filter(note => note.part === 'drums'),
              sourceNotes.filter(note => note.part === 'drums'), `${context}: preserve drums`);
            const bypass = notes.filter(note => note.part !== 'drums' && note.yamaha.ranges[0].ntt === 'Bypass');
            assert.deepEqual(unchangedNotes(bypass),
              unchangedNotes(sourceNotes.filter(note => note.part !== 'drums' && note.yamaha.ranges[0].ntt === 'Bypass')),
              `${context}: preserve fixed Bypass phrases, including chromatic notes`);
            bypassChecked += bypass.length;
            for (const note of notes.filter(note => note.part !== 'drums' && note.yamaha.ranges[0].ntt !== 'Bypass')) {
              const range = note.yamaha.ranges[0];
              assert.ok(keyPitches.includes(note.pitch % 12),
                `${context}: channel ${note.channel + 1}, tick ${note.tick}, ${range.ntt} produced ${pitchName(note.pitch)}`);
              assert.ok(note.pitch >= range.lowLimit && note.pitch <= range.highLimit,
                `${context}: ${pitchName(note.pitch)} outside CASM limits`);
              for (const change of note.pitchChanges ?? []) {
                if (change.pitch !== undefined) assert.ok(keyPitches.includes(change.pitch % 12),
                  `${context}: sustained note changed to ${pitchName(change.pitch)}`);
              }
              checked++;
            }
            if (exercise.sectionName === 'Main A') {
              const expectedBass = [0, 2, 4, 5].map(offset => keyPitches[(degree + offset) % 7]);
              assert.deepEqual(exercise.target.map(note => note.pitch % 12),
                Array(4).fill(expectedBass).flat(), `${context}: exact bass phrase degrees`);
              bassPhrases.push(`${chord.name}: ${exercise.target.slice(0, 4).map(note => pitchName(note.pitch)).join(' ')}`);
            }
          }
        }
        assert.ok(checked > 0 && bypassChecked > 0, `${key}: exercise both transposed and Bypass parts`);
        t.diagnostic(bassPhrases.join(' | '));
      });
    }
    assert.deepEqual(style, before);
  });

test('RocknRoll Track 1 bass: Cmaj7 source and Am7 targets, backing, density and scoring agree', { skip: !existsSync(rockPath) }, () => {
  const bytes = readFileSync(rockPath);
  const style = parseMidi(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), 'RocknRoll.sty');
  const before = structuredClone(style);
  const bassPolicy = style.notes.find(note => note.channel === 10).yamaha;
  assert.equal(sourceHarmony(bassPolicy).name, 'Cmaj7');
  assert.equal(bassPolicy.ranges[0].ntt, 'Bass');
  const source = buildExercise(style, { trackId: '0:10', level: 4 });
  assert.deepEqual(source.chords, Array(4).fill('Cmaj7'));
  assert.deepEqual(source.target.map(note => note.pitch), Array(4).fill([24, 28, 31, 33]).flat());
  const harmony = Array(4).fill(am7);
  const changed = buildExercise(style, { trackId: '0:10', level: 4, harmony });
  assert.deepEqual(changed.chords, Array(4).fill('Am7'));
  assert.deepEqual(changed.target.map(note => note.pitch), Array(4).fill([33, 36, 40, 41]).flat());
  const withoutPitch = notes => notes.map(({ pitch, pitchChanges = [], ...note }) => ({ ...note, pitchChanges }));
  assert.deepEqual(withoutPitch(changed.target), withoutPitch(source.target));
  assert.deepEqual(changed.backing.filter(note => note.part === 'drums'), source.backing.filter(note => note.part === 'drums'));
  const otherTrack = buildExercise(style, { trackId: '0:13', level: 4, harmony });
  assert.deepEqual(otherTrack.backing.filter(note => note.channel === 10).map(note => note.pitch), changed.target.map(note => note.pitch));
  const simple = buildExercise(style, { trackId: '0:10', level: 1, harmony });
  assert.equal(simple.target.length, 4);
  assert.ok(simple.target.every(note => note.pitch % 12 === 9));
  const score = new LoopScore(changed.groups, 1, 0, 100);
  changed.groups.forEach(group => group.pitches.forEach(pitch => score.input(pitch, group.tick)));
  assert.equal(score.result().score, 100);
  assert.equal(practiceExercise(changed, { bpm: 158, normalBpm: 158 }).practiceOnly, false);
  assert.deepEqual(practiceExercise(changed, { bar: 1, bpm: 158, normalBpm: 158 }).target.map(note => note.pitch), [33, 36, 40, 41]);
  assert.deepEqual(style, before);
  assert.deepEqual(buildExercise(style, { trackId: '0:10', level: 4 }), source);
});
