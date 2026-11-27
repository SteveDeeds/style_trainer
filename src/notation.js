import { Renderer, Stave, StaveNote, Voice, Formatter, Accidental, Annotation, Articulation, Dot, StaveConnector, StaveTie, Barline } from 'vexflow';
import { drumNotation } from './drum-notation.js';
import { memoryBarHidden } from './training.js';

const sharpNames = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
const flatNames = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

export const writtenPitch = note => note.pitch + (note.part === 'bass' ? 12 : 0);

function addDrumLabels(note, pitches) {
  const labels = [...new Set(pitches.map(pitch => drumNotation(pitch).label).filter(Boolean))];
  if (labels.length) note.addModifier(new Annotation(labels.join(' / '))
    .setVerticalJustification(Annotation.VerticalJustify.TOP), 0);
}

export function notationStaves(notes) {
  const staves = [];
  if (notes.some(n => n.part === 'chords')) {
    staves.push({ clef: 'treble', accepts: n => n.part === 'chords' && n.pitch >= 60 });
    staves.push({ clef: 'bass', accepts: n => n.part === 'chords' && n.pitch < 60 });
  }
  if (notes.some(n => n.part === 'bass')) {
    staves.push({ clef: 'bass', annotation: '8vb', accepts: n => n.part === 'bass' });
  }
  if (notes.some(n => n.part === 'drums')) {
    staves.push({ clef: 'percussion', accepts: n => n.part === 'drums' });
  }
  return staves;
}

const rhythmValues = [
  { size: 16, duration: 'w' }, { size: 12, duration: 'h', dots: 1 },
  { size: 8, duration: 'h' }, { size: 6, duration: 'q', dots: 1 },
  { size: 4, duration: 'q' }, { size: 3, duration: '8', dots: 1 },
  { size: 2, duration: '8' }, { size: 1, duration: '16' },
];

export function planNotationRhythm(exercise, definition) {
  const barUnits = Math.round(exercise.barTicks / exercise.ppq * 4);
  const totalUnits = barUnits * exercise.bars;
  const unitTicks = exercise.ppq / 4;
  const events = new Map();
  for (const note of exercise.target.filter(definition.accepts)) {
    const unit = Math.min(totalUnits - 1, Math.max(0, Math.round(note.tick / unitTicks)));
    if (!events.has(unit)) events.set(unit, []);
    events.get(unit).push(note);
  }
  const attacks = [...events.keys()].sort((a, b) => a - b);
  const spans = [];
  let cursor = 0;
  for (let index = 0; index < attacks.length; index++) {
    const unit = attacks[index];
    if (cursor < unit) spans.push({ unit: cursor, size: unit - cursor, sources: [] });
    const sources = [...events.get(unit)];
    for (const earlier of attacks.filter(attack => attack < unit)) {
      sources.push(...events.get(earlier).filter(note =>
        note.part !== 'bass' && note.tick + note.duration > unit * unitTicks));
    }
    const next = attacks[index + 1] ?? totalUnits;
    const available = next - unit;
    const sounding = Math.max(...sources.map(note => (note.tick + note.duration) / unitTicks - unit));
    const gap = available - sounding;
    let length;
    if (gap <= 2 + 1e-7 && rhythmValues.some(value => value.size === available)) length = available;
    else {
      length = Math.min(available, Math.max(1, Math.round(sounding)));
      const candidates = rhythmValues.filter(value =>
        value.size >= length && value.size <= available && value.size - sounding <= 2 + 1e-7);
      // Fill a clean beat before a longer rest, not just before the next attack.
      const plain = candidates.find(value => !value.dots && unit % value.size === 0);
      const longer = plain ?? candidates.at(-1);
      if (longer) length = longer.size;
    }
    spans.push({
      unit, size: length, sources, attackUnit: unit,
      staccato: sources.every(note => note.duration / unitTicks / length <= .55),
    });
    cursor = unit + length;
  }
  if (cursor < totalUnits) spans.push({ unit: cursor, size: totalUnits - cursor, sources: [] });
  const bars = Array.from({ length: exercise.bars }, () => []);
  const compound = exercise.meter.denominator === 8 && exercise.meter.numerator % 3 === 0;
  for (const span of spans) {
    let unit = span.unit;
    let remaining = span.size;
    while (remaining > 0) {
      const bar = Math.floor(unit / barUnits);
      const local = unit % barUnits;
      const limit = Math.min(remaining, barUnits - local);
      const value = rhythmValues.find(value => {
        if (value.size > limit) return false;
        if (local === 0 && value.size === barUnits) return true;
        if (compound) {
          return value.size <= 6 - local % 6 &&
            (value.size === 6 && local % 6 === 0 || value.size === 3 && local % 3 === 0 ||
              !value.dots && local % value.size === 0);
        }
        const beatUnits = 16 / exercise.meter.denominator;
        if (local % beatUnits !== 0 && value.size > beatUnits - local % beatUnits) return false;
        const base = value.dots ? value.size / 1.5 : value.size;
        return local % base === 0;
      });
      if (!value) throw new Error('Could not represent the simplified rhythm on the sixteenth-note grid.');
      bars[bar].push({
        ...value, unit: local, sources: span.sources, attackUnit: span.attackUnit,
        continuation: span.sources.length > 0 && unit !== span.attackUnit,
        staccato: span.staccato && unit === span.attackUnit,
      });
      unit += value.size;
      remaining -= value.size;
    }
  }
  return bars;
}

export function notationTieIndices(previous, entry) {
  if (!previous || !entry) return null;
  const pitches = [...new Set(entry.sources.filter(source => previous.sources.includes(source)).map(writtenPitch))];
  if (!pitches.length) return null;
  return {
    first_indices: pitches.map(pitch => previous.pitches.indexOf(pitch)),
    last_indices: pitches.map(pitch => entry.pitches.indexOf(pitch)),
  };
}

export function buildNotationVoice(exercise, definition, bar, key, showChord = false, rhythm = planNotationRhythm(exercise, definition)) {
  const { clef } = definition;
  const tickables = [];
  const ties = [];
  const entries = [];
  const flat = /b|^F$|^Dm$|^Gm$|^Cm$|^Fm$/.test(key);
  for (const event of rhythm[bar]) {
    const group = event.sources;
    const pitches = [...new Set(group.map(writtenPitch))].sort((a, b) => a - b);
    const duration = event.duration + (group.length ? '' : 'r');
    const keys = pitches.length ? pitches.map(pitch => clef === 'percussion' ? drumNotation(pitch).key :
      `${(flat ? flatNames : sharpNames)[pitch % 12]}/${Math.floor(pitch / 12) - 1}`) : [clef === 'bass' ? 'd/3' : 'b/4'];
    const note = new StaveNote({ keys, duration, dots: event.dots ?? 0, clef: clef === 'percussion' ? 'treble' : clef });
    if (clef === 'percussion' && pitches.length) addDrumLabels(note, pitches);
    if (event.dots) Dot.buildAndAttach([note], { all: true });
    if (event.unit === 0 && showChord && exercise.chords[bar]) {
      note.addModifier(new Annotation(exercise.chords[bar]).setVerticalJustification(Annotation.VerticalJustify.TOP), 0);
    }
    if (event.staccato) note.addModifier(new Articulation('a.').setPosition(3), 0);
    if (group.length) {
      const previous = entries.at(-1);
      const entry = { note, sources: group, pitches, attackUnit: event.attackUnit, continuation: event.continuation };
      const indices = notationTieIndices(previous, entry);
      if (indices) ties.push(new StaveTie({
        first_note: previous.note, last_note: note,
        ...indices,
      }));
      entries.push(entry);
    }
    tickables.push(note);
  }
  const voice = new Voice({ num_beats: exercise.meter.numerator, beat_value: exercise.meter.denominator });
  voice.addTickables(tickables);
  if (clef !== 'percussion') Accidental.applyAccidentals([voice], key === 'Unknown' ? 'C' : key);
  return { voice, ties, entries };
}

export function prepareNotationBars(exercise, definitions, key) {
  const rhythms = definitions.map(definition => planNotationRhythm(exercise, definition));
  return Array.from({ length: exercise.bars }, (_, bar) => {
    const parts = definitions.map((definition, i) => buildNotationVoice(exercise, definition, bar, key, i === 0, rhythms[i]));
    const formatter = new Formatter();
    parts.forEach(part => formatter.joinVoices([part.voice]));
    const minimumWidth = formatter.preCalculateMinTotalWidth(parts.map(part => part.voice));
    return { parts, formatter, minimumWidth };
  });
}

export class Notation {
  constructor(element, onAudition = null) { this.element = element; this.onAudition = onAudition; }
  render(exercise, key) {
    this.element.replaceChildren();
    this.element.scrollTop = 0;
    this.previousBar = null;
    this.feedbackEntries = [];
    this.allFeedbackEntries = [];
    this.feedbackMarks = [];
    this.memoryBars = [];
    this.memoryTies = [];
    this.drumLegend = null;
    this.svg = null;
    this.exercise = exercise;
    const staffDefinitions = notationStaves(exercise.target);
    const hasBass = staffDefinitions.some(staff => staff.annotation === '8vb');
    if (!staffDefinitions.length) {
      this.element.textContent = 'No notes for this focus in the selected section. Choose a different focus or density.';
      this.positions = [];
      return;
    }
    const bars = prepareNotationBars(exercise, staffDefinitions, key);
    const headerWidth = Math.max(...staffDefinitions.map(definition => {
      const stave = new Stave(0, 0, 1000);
      stave.addClef(definition.clef, 'default', definition.annotation);
      if (definition.clef !== 'percussion' && key !== 'Unknown') stave.addKeySignature(key);
      stave.addTimeSignature(`${exercise.meter.numerator}/${exercise.meter.denominator}`);
      return stave.getNoteStartX();
    }));
    // Count all engraved notes, rests and accidentals, not just MIDI onsets.
    const barWidth = Math.max(210, headerWidth + Math.max(...bars.map(bar => bar.minimumWidth)) + 30);
    const minimumColumns = Math.min(2, exercise.bars);
    const width = Math.max(barWidth * minimumColumns, this.element.clientWidth);
    const columns = Math.min(exercise.bars, Math.max(minimumColumns, Math.floor(width / barWidth)));
    const rows = Math.ceil(exercise.bars / columns);
    const rowHeight = staffDefinitions.length * 112 + 48;
    const renderer = new Renderer(this.element, Renderer.Backends.SVG);
    renderer.resize(width, rows * rowHeight + 12);
    const context = renderer.getContext();
    context.setFont('Arial', 12);
    this.positions = [];
    const barlineTies = [];
    for (let bar = 0; bar < exercise.bars; bar++) {
      const column = bar % columns;
      const row = Math.floor(bar / columns);
      const staveWidth = (width - 24) / columns;
      const x = 12 + column * staveWidth;
      const y = row * rowHeight + 28;
      const first = column === 0;
      const slot = context.openGroup('practice-bar');
      const content = context.openGroup('bar-notes');
      const staves = [];
      const { parts, formatter } = bars[bar];
      const voices = parts.map(part => part.voice);
      const allTies = parts.flatMap(part => part.ties);
      for (let c = 0; c < staffDefinitions.length; c++) {
        const definition = staffDefinitions[c];
        const { clef } = definition;
        const stave = new Stave(x, y + c * 112, staveWidth);
        if (first) {
          stave.addClef(clef, 'default', definition.annotation);
          if (clef !== 'percussion' && key !== 'Unknown') stave.addKeySignature(key);
          stave.addTimeSignature(`${exercise.meter.numerator}/${exercise.meter.denominator}`);
        } else stave.setBegBarType(Barline.type.NONE);
        stave.setContext(context);
        stave.draw();
        staves.push(stave);
      }
      const noteStartX = Math.max(...staves.map(stave => stave.getNoteStartX()));
      staves.forEach(stave => stave.setNoteStartX(noteStartX));
      formatter.format(voices, staves[0].getNoteEndX() - noteStartX - 14);
      voices.forEach((voice, i) => voice.draw(context, staves[i]));
      parts.forEach((part, i) => part.entries.forEach(entry => this.feedbackEntries.push({
        ...entry, stave: staves[i], definition: staffDefinitions[i], bar,
      })));
      if (bar > 0) parts.forEach((part, i) => {
        const entry = part.entries[0];
        const previous = bars[bar - 1].parts[i].entries.at(-1);
        const indices = notationTieIndices(previous, entry);
        if (!indices) return;
        if (first) {
          barlineTies.push({ tie: new StaveTie({ first_note: previous.note, ...indices }), bars: [bar - 1, bar] });
          barlineTies.push({ tie: new StaveTie({ last_note: entry.note, ...indices }), bars: [bar - 1, bar] });
        } else barlineTies.push({ tie: new StaveTie({
          first_note: previous.note, last_note: entry.note, ...indices,
        }), bars: [bar - 1, bar] });
      });
      allTies.forEach(tie => tie.setContext(context).draw());
      if (first && staves.length > 1) new StaveConnector(staves[0], staves.at(-1)).setType(StaveConnector.type.BRACKET).setContext(context).draw();
      context.closeGroup();
      const message = context.openGroup('memory-message');
      context.fillText('Play by memory', x + staveWidth / 2 - 44, y + 48);
      context.closeGroup();
      context.closeGroup();
      this.memoryBars.push({ slot, content, message });
      context.fillText(String(exercise.sourceBar ?? bar + 1).padStart(2, '0'), x + 4, y - 10);
      const anchors = new Map();
      voices.forEach(voice => {
        const tickables = voice.getTickables();
        const total = tickables.reduce((sum, note) => sum + note.getTicks().value(), 0);
        let elapsed = 0;
        tickables.forEach(note => {
          anchors.set(elapsed / total, note.getNoteHeadBeginX());
          elapsed += note.getTicks().value();
        });
      });
      anchors.set(1, staves[0].getNoteEndX());
      const visibleAnchors = [...anchors].sort(([a], [b]) => a - b);
      this.positions.push({
        anchors: visibleAnchors, visibleAnchors, hiddenAnchors: [[0, x + 24], [1, x + staveWidth - 24]],
        y: y + 4, height: staffDefinitions.length * 112 - 18, staves, definitions: staffDefinitions,
      });
    }
    barlineTies.forEach(({ tie, bars }) => {
      const element = context.openGroup('bar-tie');
      tie.setContext(context).draw();
      context.closeGroup();
      this.memoryTies.push({ element, bars });
    });
    const svg = this.element.querySelector('svg');
    this.svg = svg;
    this.context = context;
    this.exercise = exercise;
    this.key = key;
    this.hasBass = hasBass;
    this.allFeedbackEntries = this.feedbackEntries;
    for (const entry of this.feedbackEntries) {
      entry.heads = [...(entry.note.getSVGElement()?.querySelectorAll('.vf-notehead') ?? [])];
    }
    if (this.onAudition) for (const entry of this.feedbackEntries) {
      const heads = entry.heads;
      heads.forEach((head, index) => {
        const source = entry.sources.find(source => writtenPitch(source) === entry.pitches[index]);
        if (!source) return;
        head.style.cursor = 'pointer';
        head.setAttribute('role', 'button');
        head.setAttribute('tabindex', '0');
        const label = source.part === 'drums' ?
          `${drumNotation(source.pitch).name}, MIDI note ${source.pitch}` : `MIDI note ${source.pitch}`;
        head.setAttribute('aria-label', `Play ${label}`);
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = label;
        head.append(title);
        head.addEventListener('click', () => this.onAudition(source));
        head.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            this.onAudition(source);
          }
        });
      });
    }
    svg.setAttribute('role', 'img');
    this.cursor = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    this.cursor.setAttribute('width', '3');
    this.cursor.setAttribute('fill', '#00a88d');
    this.cursor.setAttribute('opacity', '.75');
    this.cursor.style.pointerEvents = 'none';
    svg.append(this.cursor);
    const drumPitches = [...new Set(exercise.target.filter(source => source.part === 'drums').map(source => source.pitch))].sort((a, b) => a - b);
    if (drumPitches.length) this.renderDrumKey(drumPitches);
    this.updateMemory(exercise);
    this.update(0);
  }
  updateMemory(exercise) {
    if (exercise.target !== this.exercise?.target || exercise.backing !== this.exercise?.backing) {
      throw new Error('Memory notation updates require the same source pattern.');
    }
    this.exercise = exercise;
    if (!this.svg) return;
    const scrollTop = this.element.scrollTop;
    const hidden = bar => memoryBarHidden(exercise, bar * exercise.barTicks);
    this.memoryBars.forEach(({ slot, content, message }, bar) => {
      slot.replaceChildren(hidden(bar) ? message : content);
      this.positions[bar].anchors = hidden(bar) ? this.positions[bar].hiddenAnchors : this.positions[bar].visibleAnchors;
    });
    this.memoryTies.forEach(({ element, bars }) => {
      if (bars.some(hidden)) element.remove();
      else this.svg.insertBefore(element, this.cursor);
    });
    this.feedbackEntries = this.allFeedbackEntries.filter(entry => !hidden(entry.bar));
    this.svg.setAttribute('aria-label', `${exercise.bars} bars, ${exercise.hiddenBars || 0} to play by memory, ${exercise.meter.numerator}/${exercise.meter.denominator}. Chords: ${exercise.chords.filter((chord, bar) => chord && !hidden(bar)).join(', ')}.${this.hasBass ? ' Bass guitar is written one octave higher; the bass clef 8 below indicates sounding one octave lower.' : ''}`);
    if (this.drumLegend) {
      const pitches = new Set(exercise.target.filter(note => note.part === 'drums' && !memoryBarHidden(exercise, note.tick)).map(note => note.pitch));
      this.drumLegend.querySelector('.drum-key-items').replaceChildren(
        ...this.drumLegendItems.filter(item => pitches.has(Number(item.dataset.pitch))),
      );
      if (pitches.size) this.element.append(this.drumLegend);
      else this.drumLegend.remove();
    }
    this.element.scrollTop = scrollTop;
  }
  renderDrumKey(pitches) {
    const legend = document.createElement('details');
    legend.className = 'drum-key';
    legend.open = pitches.length <= 12;
    const summary = document.createElement('summary');
    summary.textContent = 'Drum notation key';
    const explanation = document.createElement('p');
    explanation.textContent = 'Drums use oval heads; cymbals and cross-stick use X heads. Cross-stick shares the snare space. Open hi-hat uses a circled X; pedal hi-hat is below the staff. Extra percussion is explicitly labeled. Positions vary between publishers; this is the key for this exercise.';
    const items = document.createElement('div');
    items.className = 'drum-key-items';
    for (const pitch of pitches) {
      const descriptor = drumNotation(pitch);
      const item = document.createElement('div');
      item.className = 'drum-key-item';
      item.dataset.pitch = pitch;
      const drawing = document.createElement('div');
      const renderer = new Renderer(drawing, Renderer.Backends.SVG);
      renderer.resize(110, 110);
      const context = renderer.getContext();
      const stave = new Stave(0, 35, 105).addClef('percussion').setContext(context).draw();
      const note = new StaveNote({ keys: [descriptor.key], duration: 'q', clef: 'treble' });
      const voice = new Voice({ num_beats: 1, beat_value: 4 }).addTickables([note]);
      new Formatter().joinVoices([voice]).format([voice], 40);
      voice.draw(context, stave);
      drawing.querySelector('svg').setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = `${descriptor.name} · ${descriptor.symbol} · MIDI ${pitch}`;
      item.append(drawing, label);
      items.append(item);
    }
    legend.append(summary, explanation, items);
    this.drumLegendItems = [...items.children];
    this.element.append(legend);
    this.drumLegend = legend;
  }
  clearFeedback() {
    for (const entry of this.allFeedbackEntries ?? []) {
      for (const head of entry.heads ?? []) {
        head.removeAttribute('data-timing');
        head.style.removeProperty('fill');
        head.style.removeProperty('stroke');
        head.querySelectorAll('path').forEach(path => { path.style.removeProperty('fill'); path.style.removeProperty('stroke'); });
      }
    }
    for (const mark of this.feedbackMarks ?? []) mark.remove();
    this.feedbackMarks = [];
  }
  feedback(pitch, tick, correct, credit = 1) {
    if (!this.positions?.length || !this.exercise) return;
    if (correct && !memoryBarHidden(this.exercise, tick)) {
      const entries = this.feedbackEntries.filter(entry => entry.sources.some(source =>
        source.pitch === pitch && Math.abs(source.tick - tick) < 1e-5));
      for (const entry of entries) {
        const source = entry.sources.find(source => source.pitch === pitch);
        const index = entry.pitches.indexOf(writtenPitch(source));
        const head = entry.heads?.[index];
        if (head) {
          const color = credit === .5 ? '#2479c9' : '#008d42';
          head.setAttribute('data-timing', credit === .5 ? 'close' : 'perfect');
          head.style.fill = color;
          head.style.stroke = color;
          head.querySelectorAll('path').forEach(path => { path.style.fill = color; path.style.stroke = color; });
        }
      }
      return;
    }
    const bar = Math.max(0, Math.min(this.exercise.bars - 1, Math.floor(tick / this.exercise.barTicks)));
    const position = this.positions[bar];
    const part = this.exercise.target[0]?.part;
    const source = { pitch, part };
    const staffIndex = Math.max(0, position.definitions.findIndex(definition => definition.accepts(source)));
    const definition = position.definitions[staffIndex];
    const written = writtenPitch(source);
    const flat = /b|^F$|^Dm$|^Gm$|^Cm$|^Fm$/.test(this.key);
    const name = (flat ? flatNames : sharpNames)[written % 12];
    const key = definition.clef === 'percussion' ? drumNotation(pitch).key : `${name}/${Math.floor(written / 12) - 1}`;
    const note = new StaveNote({ keys: [key], duration: '8', clef: definition.clef === 'percussion' ? 'treble' : definition.clef });
    if (definition.clef === 'percussion') addDrumLabels(note, [pitch]);
    note.setStave(position.staves[staffIndex]);
    if (definition.clef !== 'percussion' && name.length > 1) note.addModifier(new Accidental(name.slice(1)), 0);
    const fraction = Math.max(0, Math.min(1, (tick - bar * this.exercise.barTicks) / this.exercise.barTicks));
    const x = this.positionX(position, fraction);
    const voice = new Voice({ num_beats: 1, beat_value: 4 }).setMode(Voice.Mode.SOFT).addTickables([note]);
    new Formatter().joinVoices([voice]).format([voice], 50);
    const tickContext = note.getTickContext();
    tickContext.setX(tickContext.getX() + x - note.getNoteHeadBeginX());
    const color = correct ? credit === .5 ? '#2479c9' : '#008d42' : '#ce3030';
    note.setStyle({ fillStyle: color, strokeStyle: color });
    note.setContext(this.context).draw();
    const element = note.getSVGElement();
    if (element) {
      element.setAttribute('aria-label', `${correct ? 'Correct' : 'Incorrect'} MIDI note ${pitch}`);
      this.feedbackMarks.push(element);
    }
  }
  positionX(position, fraction) {
    const anchors = position.anchors;
    for (let i = 1; i < anchors.length; i++) {
      const [end, endX] = anchors[i];
      if (fraction <= end) {
        const [start, startX] = anchors[i - 1];
        return startX + (fraction - start) / (end - start) * (endX - startX);
      }
    }
    return anchors.at(-1)[1];
  }
  update(tick, barTicks) {
    if (!this.cursor || !this.positions?.length) return;
    const bar = barTicks ? Math.min(this.positions.length - 1, Math.floor(tick / barTicks)) : 0;
    const pos = this.positions[bar];
    const fraction = barTicks ? (tick % barTicks) / barTicks : 0;
    this.cursor.setAttribute('x', this.positionX(pos, fraction));
    this.cursor.setAttribute('y', pos.y);
    this.cursor.setAttribute('height', pos.height);
    if (bar !== this.previousBar) {
      if (pos.y < this.element.scrollTop || pos.y + pos.height > this.element.scrollTop + this.element.clientHeight) {
        this.element.scrollTop = Math.max(0, pos.y - 16);
      }
      this.previousBar = bar;
    }
  }
}
