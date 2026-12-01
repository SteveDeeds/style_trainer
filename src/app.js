import './style.css';
import { createDemo, parseMidi } from './midi.js';
import { buildExercise, buildStylePreview, inferChord, initialHarmony, LAYERS, masteryFanfarePitches, memoryBarHidden, medianTimingOffset, partOf, pitchName, practiceExercise, practiceLayers, Progression, QUALIFYING_SCORE, randomHarmony, STYLE_PARTS, stylePartOf, styleTracks, targetGroupAt, TIMING_TOLERANCE_MS, trackIdOf } from './training.js';
import { AudioEngine, monitorNote, SFX_TYPES } from './audio.js';
import { MidiController } from './controller.js';
import { Notation } from './notation.js';
import { PianoKeyboard, pianoTargets } from './piano.js';
import { Transport } from './transport.js';
import { sourceHarmony } from './yamaha.js';
import { drumNotation } from './drum-notation.js';
import { analyzeDifficulty, DIFFICULTY_VERSION, difficultyLabel } from './difficulty.js';
import { filterStyleRows, readRecentStyles, rememberRecentStyle, styleEntryKey, TEMPO_BANDS } from './style-browser.js';
import { assetUrl } from './assets.js';
import { clearSavedSounds, downloadSounds, readSavedSounds, saveSounds, validateStarter } from './soundfont-cache.js';
import { folderPermission, forgetStyleFolder, readLastStyle, readStyleAnalysis, readStyleEntry, readStyleFolder, saveLastStyle, saveStyleAnalysis, saveStyleFolder, scanStyleFolder, stylesFromFiles } from './style-folder.js';
import { buildMasteryView, evaluateTrophies, leafProgress, loadMastery, qualifiesForDetailedMastery, recordAdvancementToMastery, recordLoopToMastery, registerStyleCatalog, saveMastery, TROPHIES } from './mastery.js';
import { ProgressSync } from './progress-sync.js';

const icons = {
  play: '<path d="m8 5 11 7-11 7Z"/>',
  step: '<path d="M9 4v5m6-3v5M7 12h4v7H7zm6 2h4v7h-4z"/>',
  record: '<circle cx="12" cy="12" r="6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  loop: '<path d="M19 8a8 8 0 0 0-13-2L3 9m0-5v5h5m-3 7a8 8 0 0 0 13 2l3-3m0 5v-5h-5"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  speaker: '<path d="m11 5-5 4H3v6h3l5 4Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="connection-slash" d="m3 3 18 18"/>',
  keyboard: '<g class="piano-outline"><rect x="3" y="3" width="18" height="18" fill="none"/><path d="M9 3v18m6-18v18"/></g><g class="piano-black-keys" stroke="currentColor" stroke-width="1"><rect x="7.5" y="3" width="3" height="10"/><rect x="13.5" y="3" width="3" height="10"/></g><path class="connection-slash" d="m3 3 18 18"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
document.querySelector('#app').innerHTML = `
  <header class="site-header">
    <a class="brand" href="./" aria-label="Style Trainer home"><span class="brand-mark">≋</span><span>style<span class="brand-light">trainer</span><small>FIND YOUR GROOVE</small></span></a>
    <div class="header-actions">
      <button id="open-mastery" class="header-button" aria-haspopup="dialog">Mastery</button>
      <button id="open-style" class="header-button" aria-haspopup="dialog">style</button>
      <button id="open-devices" class="header-button" aria-haspopup="dialog">Devices & Audio
        <span id="device-summary" class="connection-icons">
          <span id="audio-connection" class="connection-icon idle" role="img" aria-label="Audio not ready" title="Audio not ready">${icon('speaker')}</span>
          <span id="midi-connection" class="connection-icon idle" role="img" aria-label="MIDI disconnected" title="MIDI disconnected">${icon('keyboard')}</span>
        </span>
      </button>
      <button id="header-account" class="header-button" aria-haspopup="dialog" aria-controls="mastery-dialog" disabled>login</button>
      <button id="header-logout" class="header-button" hidden>logout</button>
    </div>
  </header>
  <main>
    <section class="style-strip" aria-label="Exercise settings">
      <div class="style-title"><h2 id="style-name"></h2><span id="style-difficulty" class="difficulty-label"></span><label>Section <select id="section" aria-label="Style section"></select></label></div>
      <label class="focus-label">Track <select id="focus" aria-label="Practice track"></select></label>
      <div class="metric"><span id="key-label" class="field-label">KEY SIGNATURE</span><strong id="key"></strong><span id="meter" class="metric-sub"></span></div>
      <label class="metric"><span class="field-label">BASE TEMPO</span><span class="tempo-input"><input id="bpm" type="number" min="30" max="240" value="96" aria-label="Tempo in BPM"><small>BPM</small></span></label>
      <label class="metric"><span class="field-label">LENGTH</span><select id="bars" aria-label="Exercise length in bars">${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${i === 3 ? 'selected' : ''}>${i + 1} ${i ? 'bars' : 'bar'}</option>`).join('')}</select></label>
    </section>
    <section class="practice-settings" aria-label="Practice drills">
      <label>Speed <select id="practice-speed" aria-label="Practice speed"><option value="125">125% · bonus speed</option><option value="100" selected>100% · normal</option><option value="90">90%</option><option value="75">75%</option><option value="50">50%</option><option value="25">25%</option></select></label>
      <label>Range <select id="practice-bar" aria-label="Practice bar"><option value="">Full pattern</option></select></label>
      <label><input id="solo" type="checkbox"> Solo practice track</label>
      <label><input id="click" type="checkbox" checked> Click</label>
      <button id="open-harmony" class="small-button" popovertarget="harmony-popover" aria-controls="harmony-popover">Chord progression: Original</button>
      <label><input id="show-keys" type="checkbox" aria-controls="keys-panel"> On-screen keys</label>
    </section>
    <p id="track-difficulty" class="difficulty-explanation"></p>
    <section class="workspace">
      <section class="density-panel" aria-label="Difficulty progression">
        <div class="density-heading"><span class="level-badge" id="level-badge">LEVEL 1 / 4</span><strong id="density-name"></strong></div>
        <div id="layers" class="layer-progress"></div>
      </section>
      <div class="score-heading"><div class="mode-summary"><span class="status-dot" id="status-dot"></span><strong id="mode-label">Ready when you are</strong><span id="mode-description">Choose a mode below to begin</span></div><div class="measure-display"><span id="measure">BAR 01 / 04</span><span id="beat-dots" class="beat-dots"></span></div></div>
      <div class="progress-summary"><strong id="accuracy" aria-label="Latest loop accuracy">—<small>%</small></strong><span id="streak-label">${QUALIFYING_SCORE}%+ for 3 loops to level up</span><div id="streak" class="streak"></div></div>
      <div id="practice-status" class="practice-status">Full pattern · eligible for level-up</div>
      <div class="timing-legend" aria-label="Note timing colors"><span class="timing-perfect">Green: perfect · full credit</span><span class="timing-close">Blue: close · half credit</span></div>
      <div id="notation" class="notation" aria-live="off"></div>
      <section class="piano-panel" aria-label="Piano note indicator">
        <div class="piano-heading"><strong>88-key piano</strong><span><i class="piano-target-swatch"></i> Target notes <i class="piano-held-swatch"></i> Held input</span><span>Display only · A0 to C8</span></div>
        <div id="piano-keyboard" class="piano-keyboard"></div>
        <p id="piano-status" class="piano-status" aria-live="off"></p>
      </section>
      <div class="timeline"><div id="timeline-fill"></div></div>
      <div class="score-footer"><span id="score-detail">Record a loop to see your accuracy.</span><span id="loop-count">Loop 1</span></div>
    </section>
    <div id="notice" class="notice" role="status">Start with Play, use Step to learn the notes, then Record to test your groove.</div>
    <div class="input-monitor"><p id="input-feedback" role="status">Match the exact MIDI pitches in the score.</p></div>
    <details class="results-details"><summary>Recent loops & scoring details</summary><p id="score-status">Your next personal best awaits</p><div id="score-history" class="score-history" aria-label="Recent loop scores"></div><p id="score-diagnostic" class="score-diagnostic">Pitch and timing feedback appears after each recorded loop.</p></details>
    <section id="keys-panel" class="controller-card" aria-label="On-screen playable keys" hidden>
        <div class="controller-top"><span id="target-hint">Target notes for the first step</span></div>
        <div id="practice-pads" class="practice-pads" aria-label="Playable target notes"></div>
        <p class="controller-tip">Hold chord notes together. Tap drum pads. Keyboard shortcuts appear on each pad.</p>
    </section>
  </main>
  <dialog id="style-dialog" class="setup-drawer" aria-labelledby="style-dialog-title">
    <div class="dialog-heading"><h2 id="style-dialog-title">Choose your style</h2><button data-close="style-dialog" aria-label="Close style library">×</button></div>
    <p class="drawer-notice" data-notice role="status"></p>
    <p>Select a style to hear a four-bar C - G - Am - F preview with all parts. Load it when you are ready to practice. Importing a style or restoring the demo also previews it.</p>
    <div class="style-browser-tools">
      <label>Search styles<input id="style-search" type="search" placeholder="Style or folder name"></label>
      <label>Sort by<select id="style-sort"><option value="name">Name</option><option value="tempo">Tempo</option><option value="meter">Meter</option><option value="difficulty">Difficulty</option><option value="folder">Folder</option></select></label>
      <button id="style-reset-filters" class="small-button">Clear filters</button>
      <button id="style-recent" class="small-button filter-button" aria-pressed="false" title="Last 10 styles loaded for practice">Recent</button>
    </div>
    <div class="style-browser-filters">
      <fieldset><legend>Folders</legend><div id="style-folder-filters" class="filter-buttons"></div></fieldset>
      <fieldset><legend>Tempo bands (BPM)</legend><div id="style-tempo-filters" class="filter-buttons"></div></fieldset>
      <fieldset><legend>Meter</legend><div id="style-meter-filters" class="filter-buttons"></div></fieldset>
      <fieldset><legend>Difficulty</legend><div id="style-level-filters" class="filter-buttons"></div></fieldset>
    </div>
    <p class="style-filter-hint">No buttons selected means all. Selected buttons combine within each group; different filter groups must all match. Tempo names are browsing ranges, not strict musical definitions.</p>
    <p id="style-result-count" role="status"></p>
    <div id="style-results" class="style-results" aria-label="Style results"></div>
    <label class="legacy-style-select">Style library <select id="library-style" aria-label="Local style"><option value="">Choose a local style…</option></select></label>
    <button id="load-style" class="small-button" disabled>Load style</button>
    <p id="difficulty-status" role="status"></p>
    <details id="style-excluded" hidden><summary>Excluded styles</summary><ul id="style-excluded-list"></ul></details>
    <div id="library-difficulty" class="difficulty-breakdown"></div>
    <div class="drawer-actions"><button id="open-style-folder" class="small-button">Open style folder</button><button id="restore-style-folder" class="small-button" hidden>Open remembered folder</button><button id="forget-style-folder" class="small-button" hidden>Forget folder</button><input id="style-folder-files" type="file" webkitdirectory multiple hidden></div>
    <p id="folder-status" role="status">Choose an extracted style collection. Files stay on your device; supported folders can be remembered in this browser.</p>
    <p id="library-status">Loading local library…</p>
    <div class="drawer-actions"><label class="upload-button">${icon('upload')} Import style<input id="style-file" type="file" accept=".mid,.midi,.sty,.prs,.sst" class="file-input"></label><button id="demo" class="small-button" title="Restore the built-in demo">Restore demo</button></div>
    <p>Looking for styles? Visit <a href="https://www.jjazzlab.org/en/resources/" target="_blank" rel="noopener noreferrer">JJazzLab's style resources</a>. Check the source's terms, download and extract files on your device, then import an individual .sty, .prs or .sst here. Style Trainer does not distribute or automatically download that collection.</p>
  </dialog>
  <dialog id="devices-dialog" class="setup-drawer" aria-labelledby="devices-dialog-title">
    <div class="dialog-heading"><h2 id="devices-dialog-title">Devices & Audio</h2><button data-close="devices-dialog" aria-label="Close devices and audio">×</button></div>
    <p class="drawer-notice" data-notice role="status"></p>
    <div class="controller-top"><span id="input-status" class="tiny-tag">NO MIDI INPUT</span><button id="connect-midi" class="small-button">Connect MIDI</button></div>
        <div class="device-selectors"><label>Input <select id="midi-input" aria-label="MIDI input"><option value="">On-screen only</option></select></label><label>LED output <select id="midi-output" aria-label="MIDI LED output"><option value="">Off</option></select></label></div>
    <section class="audio-strip" aria-label="Audio settings"><div><b id="audio-status">JJazzLab SoundFont</b><small id="audio-detail">Local GM sound · loads on first playback</small></div><button id="load-local-font" class="small-button">Load local SoundFont</button><label class="sf-upload">Load .sf2<input id="sf-file" type="file" accept=".sf2" class="file-input"></label><label class="preview-option"><input id="preview" type="checkbox"> Preview synth</label></section>
    <section id="starter-setup" hidden aria-label="Starter sound setup">
      <p id="starter-guide">Load starter sounds once (~31 MiB), then they can be saved in this browser. No file moving or folder setup is needed. Or select your own .sf2 from Downloads, or explicitly choose Preview synth (not GM-quality).</p>
      <progress id="sound-progress" hidden aria-label="Starter sound download progress"></progress>
      <button id="cancel-sounds" class="small-button" hidden>Cancel sound loading</button>
      <p id="cache-status" role="status">Starter sounds have not been saved in this browser.</p>
      <button id="clear-sounds" class="small-button">Remove saved starter sounds</button>
      <p><a href="https://www.schristiancollins.com/generaluser" target="_blank" rel="noopener noreferrer">About GeneralUser GS by S. Christian Collins</a> · <a id="sound-license" target="_blank" rel="noopener noreferrer">SoundFont license</a></p>
    </section>
    <label>Click sound <select id="click-sound" aria-label="Click sound"><option value="clave">Clave</option><option value="side-stick">Side stick</option></select></label>
    <section class="sfx-settings" aria-label="Sound effects">
      <h3>Sound effects</h3>
      <label>SFX type <select id="sfx-type" aria-describedby="sfx-description">${Object.entries(SFX_TYPES).map(([value, name]) => `<option value="${value}">${name}</option>`).join('')}</select></label>
      <p id="sfx-description">Band leader uses spoken encouragement. Video game uses synthesized tones and arpeggios. None silences these effects, not instruments or the metronome. Saved in this browser.</p>
    </section>
    <section class="latency-strip" aria-label="Timing calibration">
      <div><b>Timing calibration</b><small id="latency-detail">Detected audio delay appears after sound starts.</small></div>
      <label>Extra delay <input id="latency-adjust" type="number" min="-300" max="800" step="5" value="0" aria-label="Extra audio delay in milliseconds"> ms</label>
      <button id="calibrate-latency" class="small-button" disabled>Calibrate from last recording</button>
      <p id="latency-status" role="status">Record a loop, playing exactly with what you hear, then calibrate if every note reads late or early.</p>
    </section>
    <details class="results-details"><summary>MIDI diagnostics & style metadata</summary>
        <div class="controller-top"><span>Launchpad LEDs: LPX MIDI / second Windows port, Lighting Custom mode. Channel 1 is steady.</span><button id="test-led" class="small-button">Test LED</button></div>
        <p id="received-note">No input notes received yet.</p><p id="target-description"></p>
    </details>
  </dialog>
  <section id="harmony-popover" class="harmony-popover" popover aria-labelledby="harmony-title">
    <div class="dialog-heading"><h2 id="harmony-title">Chord progression</h2><button popovertarget="harmony-popover" popovertargetaction="hide" aria-label="Close chord progression options">×</button></div>
    <p class="drawer-notice" data-notice role="status"></p>
    <label>Progression key <select id="harmony-key" aria-label="Chord progression key">${['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'Abm', 'Ebm', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m'].map(key => `<option value="${key}">${key.endsWith('m') ? key.slice(0, -1) + ' minor' : key + ' major'}</option>`).join('')}</select></label>
    <p id="harmony-summary">Original harmony</p>
    <div class="drawer-actions"><button id="randomize-chords" class="small-button">Randomize chords</button><button id="restore-chords" class="small-button" disabled>Restore harmony</button></div>
    <p>Roots on scale degrees 1–6: 50% triads, 40% sevenths, 5% ninths, 5% sus4. Ninths and sus4 use a seventh instead if they would leave the key. One chord per bar. Changing harmony shows every bar and resets memory practice and the qualifying-loop count, not unlocked levels or mastery. Learn the new pattern before playing it by memory. Full-pattern randomized exercises qualify for speed and level advancement.</p>
  </section>
  <footer class="transport-shell"><div class="transport-inner"><span id="transport-caption" class="transport-caption">Start with a little listening.</span><nav class="transport" aria-label="Transport and practice modes"><button id="play" class="mode-button play-button" aria-pressed="false">${icon('play')}<span>PLAY<small>Listen</small></span></button><button id="step" class="mode-button" aria-pressed="false">${icon('step')}<span>STEP<small>Wait for notes</small></span></button><button id="record" class="mode-button record-button" aria-pressed="false">${icon('record')}<span>RECORD<small>Test yourself</small></span></button><button id="stop" class="mode-button stop-button" aria-pressed="true">${icon('stop')}<span>STOP<small>Reset</small></span></button><button id="loop" class="loop-button" aria-pressed="true">${icon('loop')}<span>LOOP: ON</span></button></nav><label class="volume-label">Volume <input id="volume" type="range" min="0" max="100" value="65" aria-label="Volume"></label></div></footer>
  <dialog id="mastery-dialog" class="setup-drawer mastery-showcase" aria-labelledby="mastery-dialog-title">
    <div class="dialog-heading"><h2 id="mastery-dialog-title">Style Mastery & Trophies</h2><button data-close="mastery-dialog" aria-label="Close mastery and trophies">×</button></div>
    <p class="drawer-notice" data-notice role="status"></p>
    <div class="drawer-actions"><button id="help" class="small-button" aria-label="Open practice guide">Practice guide</button></div>
    <section class="progress-account" aria-label="Progress account">
      <h3>Save your progress across devices</h3>
      <p id="progress-account-name">Not signed in</p>
      <p id="progress-sync-status" role="status">Checking sign-in. Signed-out progress stays in this browser only.</p>
      <label id="progress-merge-option"><input id="progress-merge-guest" type="checkbox" checked> Merge this browser's signed-out progress into the account I choose</label>
      <div class="drawer-actions">
        <button id="progress-sign-in" class="small-button" disabled>Sign in with Google</button>
        <button id="progress-sign-out" class="small-button" hidden>Sign out</button>
        <button id="progress-sync-retry" class="small-button" hidden>Retry sync</button>
      </div>
      <p>Use the same Google account here and on the hosted app. Only scores, mastery and trophies sync, including style and track names. Music files, sounds, MIDI devices and practice settings stay local. Signing out returns to separate browser-only progress.</p>
    </section>
    <div class="mastery-overview">
      <div class="mastery-stat-card"><span class="stat-number" id="mastery-stat-mastered">0</span><span class="stat-label">Styles Mastered</span></div>
      <div class="mastery-stat-card"><span class="stat-number" id="mastery-stat-trophies">0</span><span class="stat-label">Trophies</span></div>
      <div class="mastery-stat-card"><span class="stat-number" id="mastery-stat-flawless">0</span><span class="stat-label">100% Loops</span></div>
    </div>
    <div class="mastery-tabs" role="tablist" aria-label="Mastery showcase">
      <button id="mastery-tab-styles" role="tab" aria-selected="true" aria-controls="mastery-panel-styles">Style Mastery</button>
      <button id="mastery-tab-trophies" role="tab" aria-selected="false" aria-controls="mastery-panel-trophies" tabindex="-1">Trophy Case</button>
    </div>
    <section id="mastery-panel-styles" class="mastery-section mastery-tab-panel" role="tabpanel" aria-labelledby="mastery-tab-styles">
      <div class="mastery-section-header">
        <h3>Your style journey</h3>
        <span class="mastery-subtitle">Open a style, then a section, to see every playable instrument.</span>
      </div>
      <div id="mastery-styles-list" class="mastery-styles-list"></div>
    </section>
    <section id="mastery-panel-trophies" class="mastery-section mastery-tab-panel" role="tabpanel" aria-labelledby="mastery-tab-trophies" hidden>
      <div class="mastery-section-header">
        <h3>Trophy Case</h3>
        <span class="mastery-subtitle">Milestones & secret achievements</span>
      </div>
      <div id="trophies-grid" class="trophies-grid"></div>
    </section>
  </dialog>
  <dialog id="help-dialog"><div class="dialog-heading"><h2>Find your groove.</h2><button id="close-help" aria-label="Close practice guide">×</button></div>
    <p><b>Play</b> loops the target arrangement and lights MIDI notes. <b>Step</b> freezes at each target onset until you play the pitches. Hold melodic shapes together; drum hits can be tapped in sequence. <b>Record</b> gives a one-bar count-in, mutes your target part, and scores each loop.</p>
    <p>Timing accuracy uses musical subdivision tolerances: <b>green</b> notes within <b>±1/32 note</b> receive full credit; <b>blue</b> notes within <b>±1/16 note</b> receive half credit. Notes worse than ±1/16 note receive no credit and count as extra notes. Wrong pitches count against you. Score <b>${QUALIFYING_SCORE}% or higher on three recorded loops</b> to advance to the next level or increase speed. They do not need to be consecutive; lower scores keep your earned qualifying loops. Each qualifying pattern of four bars or more lights a progress LED and plays "huh" or "yeah". The third lights all three LEDs and plays a longer phrase, "let's go" or "yeah like that", before progress resets at the next speed or density. Perfect scores also count toward stars and crowns in your Trophy Case.</p>
    <p><b>Mastery</b> opens a wide showcase with separate Style Mastery and Trophy Case tabs. Expand a style to see section badges and every playable instrument. Master all playable parts in each group for its Rhythm, Bass, Chord, Pad or Phrase badge; master every playable section/instrument combination for the Style Hero reward. Absent groups show N/A. Silent combinations do not count, and returning to a track resumes its saved density. Older aggregate scores remain labeled as legacy history rather than being assigned to an instrument.</p>
    <p><b>Style difficulty</b> describes recurring note attacks at full source density: Easy is eighth notes or slower, Medium is sixteenths, and Hard is thirty-seconds or faster. Shorter MIDI note durations do not make a pattern harder. Occasional harder attacks are labeled as fills. Choose your style shows sections, part groups and tracks with original tempo and coordination details. Silent tracks are hidden from the practice selector.</p>
    <p><b>Browsing styles</b> opens a large workspace overlay with search, sorting, and folder, tempo-band, meter and difficulty filter buttons. No buttons selected means all; multiple buttons in a group match either choice. Ratings describe recurring Main-section grooves, grouping small performance offsets and recognizing triplets. Harder fills are separate. Analysis is cached locally and refreshed when source bytes or rating rules change. Broken sources are excluded, with errors listed separately; original files are untouched.</p>
    <p><b>Range</b> lets you drill any individual bar. At full-pattern settings and the original base BPM, <b>Speed</b> advances through 50% → 75% → 100% after three loops each scoring ${QUALIFYING_SCORE}% or higher, not necessarily in a row. Recording continues: "pick it up" or "come on" signals a tempo increase after one bar of clicks only. An average below 60% over the last three loops slows one step (125% → 100% → 75% → 50%) with a "drop" or "lay back" sample, keeping your density level. At 100%, three qualifying loops pass the density level without a tempo-change cue. Mastering level 4 saves its checkmark, plays an in-key trumpet-style fanfare (unless SFX is None), and starts the memory challenge without stopping. You can also select 125% at any level without unlocking it; speed never automatically exceeds 125%. Changing tempo or density starts a fresh qualifying-loop count. Single-bar drills, 25%/90% speeds and a lowered base BPM remain practice-only. Loop off still finishes one pass and stops.</p>
    <p>The score emphasizes <b>note attacks</b>: short release rests can become a longer note, with a staccato dot for clearly short articulation. Meaningful rests remain. Ties are reserved for beat/bar boundaries; no automatic tenuto or legato is inferred. Audio and scoring retain source timing.</p>
    <p><b>style</b> opens the local library, import and demo controls. <b>Devices & Audio</b> contains MIDI ports, SoundFont loading, Preview synth, click sound and diagnostics. Its speaker and keyboard icons are neutral before setup, orange with a spinning circle while loading or connecting, and green when ready; red slashed icons mean an operation failed. Hover for status details. <b>Chord progression</b> offers key selection, randomization and restore. Enable <b>On-screen keys</b> for playable pads; MIDI works with them hidden. Click a level indicator while stopped to skip ahead for the same credit. Three full-pattern recorded loops at ${QUALIFYING_SCORE}% or higher at normal tempo on level 4 master that section/instrument without playing the easier levels. Selection alone does not award credit. Then <b>Play by memory</b> hides the last bar first. Each single ${QUALIFYING_SCORE}%+ loop hides another bar; below ${QUALIFYING_SCORE}% restores one. Pass an entirely hidden pattern to start 125% bonus speed, still by memory. Only target hints disappear; held input, played-note feedback and scoring remain. Hiding or restoring bars leaves the playback clock and backing untouched. A pass whose changed bar has already begun does not qualify; the next full pass uses the new visibility. Density and tempo changes get one full bar of clicks only at the outgoing tempo, starting on the next bar's downbeat, before the new pattern begins. This count-in plays even with Click off.</p>
    <p><b>Sound effects</b> in Devices & Audio lets you choose <b>Band leader</b> for spoken samples (the default), <b>Video game</b> for short tones and arpeggios, or <b>None</b> to silence encouragement and tempo-change cues. Instrument audio, the metronome, scoring and LEDs are unchanged. Choose while stopped; the preference is saved in this browser.</p>
    <p>Your last loaded style is saved in this browser and restored while stopped, even if its original file or folder is unavailable. Previewing a style does not replace that saved copy. Selected MIDI input and LED output ports are remembered too, including Off. After the first connection, MIDI reconnects automatically when permission is already granted or the remembered device is plugged back in. Otherwise use <b>Connect MIDI</b>. Automatic restoration never starts playback or loads sounds.</p>
    <p><b>login</b> opens the account controls in Mastery; choose <b>Sign in with Google</b> to sync your scores, levels, mastery and trophies across browsers, computers and the hosted app. When signed in, the header shows your initials and <b>logout</b>. Signed-out progress stays in this browser. The merge checkbox copies that signed-out progress into the account you choose; automatic sign-in restoration does not copy it. Cloud errors do not erase local account progress. Wait for <b>Progress synced</b> before moving to another device; use <b>Retry sync</b> after an error.</p>
    <p>Files are processed locally. Yamaha CASM source chords, NTR/NTT rules, guitar-tuning voicing, pitch limits and RTR note actions guide randomized-harmony playback; ordinary MIDI uses inferred harmony. For training, Pitch Shift and Pitch Shift to Root become new playable attacks when the pitch changes, rather than bends. Common notes and unchanged chords stay held. Guitar voicing is an approximation, not Yamaha firmware's proprietary generator. NOTE GENERATOR RTR requires style-specific data not carried by the imported MIDI and is reported as unsupported. Tempo is fixed to the selected BPM. Notation quantizes to sixteenths; scoring uses source timing plus these chord-change attacks.</p>
    <p>Use Chrome or Edge on localhost/HTTPS for MIDI. For Launchpad X LEDs, choose LPX MIDI (second Windows interface) and a compatible Lighting Custom layout. Channel 1 provides steady colour. No SysEx is sent. Generic MIDI keyboards may not support LEDs.</p>
    <p>The supplied JJazzLab SF2 is large (~340 MiB). The first load may take a few seconds. Use a smaller licensed GM SF2 or explicitly select Preview synth for lightweight practice. Preview audio is not GM-quality.</p>
  </dialog>
`;

const $ = id => document.getElementById(id);
const audio = new AudioEngine();
let style = createDemo();
let progression = new Progression(4);
let mastery = loadMastery();
let currentMasteryCatalog = null;
let masterySaveFailed = false;
const progressCounterId = crypto.randomUUID();
let progressSync = null;
let firebaseSession = null;
let progressAccount = null;
let progressAuthBusy = false;
let progressCloudStatus = 'initializing';
let pendingGuestProgress = null;
let progressRestorePending = false;
let exercise;
let randomizedHarmony = null;
let busy = false;
let startRequest = 0;
let soundfontName = 'JJazzLab SoundFont';
let library = { styles: [], soundfonts: [] };
let styleEntries = [];
let folderEntries = [];
let rememberedFolder = null;
let folderRequest = 0;
let localFontUrl = '/soundfonts/default.sf2';
let libraryReady;
let pendingMode = null;
let soundLoad = null;
let starterWarning = '';
let libraryFailure = null;
let savedStarterAvailable = false;
let localFontLoading = null;
let inputAudioPreparation = null;
let midiAutoReconnecting = null;
let midiReconnectRequested = false;
const readiness = {
  audio: { pending: 0, error: null },
  midi: { pending: 0, error: null },
};
let history = [];
let lastPadKey = '';
let completedQualifyingScores = null;
let styleSelection = 0;
let lastStyleSave = Promise.resolve();
const pressedKeys = new Map();
const pointerNotes = new Map();
const inputNotes = new Map();
const pendingInputNotes = new Map();
const litCounts = new Map();
const shortcuts = 'asdfghjklqwertyui';
const notify = (message, error = false) => {
  $('notice').textContent = message;
  $('notice').classList.toggle('error', error);
  $('notice').setAttribute('role', error ? 'alert' : 'status');
  for (const surface of document.querySelectorAll('[data-notice]')) {
    surface.textContent = message;
    surface.classList.toggle('error', error);
    surface.setAttribute('role', error ? 'alert' : 'status');
  }
};
const reportError = error => { console.error(error); notify(error.message || String(error), true); };
const controller = new MidiController(handleInput, updateDevices, reportError, {
  onPermissionChange: () => { updateReadiness(); void autoReconnectMidi(); },
});
const notation = new Notation($('notation'), note => void auditionNote(note));
const piano = new PianoKeyboard($('piano-keyboard'), $('piano-status'));
let auditionRequest = 0;
let auditionTimer = null;
let previewName = null;
const auditionNotes = new Set();
const previewTransport = new Transport({
  noteOn: (note, id) => { auditionNotes.add(note); audio.on(note, id); },
  noteOff: (note, id) => { audio.off(note, id); auditionNotes.delete(note); },
  retune: (note, pitch, id) => audio.retune(note, pitch, id),
  silence: () => {
    clearTimeout(auditionTimer);
    for (const note of auditionNotes) audio.off(note);
    auditionNotes.clear();
  },
  guide: () => {},
  onState: () => {
    if (previewName && previewTransport.mode === 'stop') {
      notify(`Preview ended: ${previewName}. Your practice settings are unchanged.`);
      previewName = null;
    }
  },
  onResult: () => {},
  onLoop: () => {},
  onError: reportError,
});
previewTransport.loop = false;
previewTransport.clickEnabled = false;
function stopAudition() {
  auditionRequest++;
  previewTransport.stop();
}
// Dialog close events can be deferred in inactive tabs.
new MutationObserver(() => {
  if (!$('style-dialog').open) stopAudition();
}).observe($('style-dialog'), { attributes: true, attributeFilter: ['open'] });
async function prepareAudition(request) {
  await libraryReady;
  if (request !== auditionRequest) return false;
  if (library.edition === 'public' && audio.soundfont === null && !audio.preview && !savedStarterAvailable) {
    showSoundSetup(pendingMode);
    notify('Choose sounds first, then select the style or click the note again to preview it.');
    return false;
  }
  if (busy) { notify('Sounds are loading. Try the preview again when loading finishes.'); return false; }
  busy = true;
  updateTransport();
  try { await ensureAudio(); }
  finally { busy = false; updateTransport(); }
  return request === auditionRequest;
}
async function auditionStyle(next, request = null) {
  if (request === null) { stopAudition(); request = auditionRequest; }
  try {
    if (transport.mode !== 'stop' || !$('style-dialog').open) return;
    const preview = buildStylePreview(next);
    if (!await prepareAudition(request) || !$('style-dialog').open) return;
    const section = next.sections.find(section => /^Main A$/i.test(section.name)) ?? next.sections[0];
    const bpm = next.tempos.filter(tempo => tempo.tick <= section.start).at(-1)?.bpm ?? 120;
    previewTransport.start('play', preview, bpm);
    previewName = next.name;
    notify(`Previewing ${next.name}: C → G → Am → F, all parts, four bars once. Close this menu or press Stop to end the preview.`);
  } catch (error) { if (request === auditionRequest) reportError(error); }
}
async function auditionNote(source) {
  stopAudition();
  const request = auditionRequest;
  try {
    if (!await prepareAudition(request)) return;
    const note = monitorNote(source.pitch, source.velocity, source);
    auditionNotes.add(note);
    audio.on(note);
    const seconds = source.duration / exercise.ppq * 60 / exercise.playbackBpm;
    auditionTimer = setTimeout(() => { audio.off(note); auditionNotes.delete(note); }, Math.max(150, Math.min(1500, seconds * 1000)));
  } catch (error) { if (request === auditionRequest) reportError(error); }
}
const transport = new Transport({
  noteOn: (note, id) => {
    audio.on(note, id);
    if (note.isTarget && !memoryBarHidden(transport.exercise, note.tick)) {
      litCounts.set(note.pitch, (litCounts.get(note.pitch) ?? 0) + 1);
      controller.light(note.pitch, true);
    }
  },
  noteOff: (note, id) => {
    audio.off(note, id);
    if (note.isTarget) {
      const count = (litCounts.get(note.pitch) ?? 1) - 1;
      if (count <= 0) {
        litCounts.delete(note.pitch);
        if (!transport.waiting?.group.pitches.includes(note.pitch)) controller.light(note.pitch, false);
      }
      else litCounts.set(note.pitch, count);
    }
  },
  retune: (note, pitch, id) => {
    audio.retune(note, pitch, id);
    if (note.isTarget) {
      const oldCount = (litCounts.get(note.pitch) ?? 1) - 1;
      if (oldCount <= 0) {
        litCounts.delete(note.pitch);
        controller.light(note.pitch, false);
      } else litCounts.set(note.pitch, oldCount);
      if (!memoryBarHidden(transport.exercise, transport.position)) {
        litCounts.set(pitch, (litCounts.get(pitch) ?? 0) + 1);
        controller.light(pitch, true);
      }
    }
  },
  silence: options => { audio.silence(options); inputNotes.clear(); pendingInputNotes.clear(); litCounts.clear(); controller.clear(); },
  guide: pitches => controller.guide(memoryBarHidden(transport.exercise, transport.position) ? [] : pitches),
  onState: () => updateTransport(),
  onResult: (result, loop, scoredExercise, inputs) => {
    history.push({ ...result, loop, level: scoredExercise.level, inputs, practiceOnly: scoredExercise.practiceOnly, speed: scoredExercise.practiceSpeed, tempoEligible: scoredExercise.nextSpeed != null });
    history = history.slice(-6);
    $('calibrate-latency').disabled = medianTimingOffset(inputs) === null;

    registerStyleCatalog(mastery, currentMasteryCatalog);
    const masteryContext = {
      sectionIndex: scoredExercise.sectionIndex,
      sectionName: scoredExercise.sectionName,
      trackId: scoredExercise.trackId,
    };
    const maxLevel = scoredExercise.maxLevel;
    const loopRes = recordLoopToMastery(mastery, {
      styleName: style.name,
      category: style.category || (style.demo ? 'Demo Style' : 'Imported Style'),
      ...masteryContext,
      level: scoredExercise.level,
      maxLevel,
      score: result.score,
      bpm: scoredExercise.playbackBpm,
      counterId: progressCounterId,
      isPracticeOnly: Boolean(scoredExercise.practiceOnly),
    });
    mastery = loopRes.mastery;
    persistMastery();
    const unlockedTrophies = [...loopRes.unlocked];

    // Ignore any result from settings that have already been replaced.
    const canSubmit = !transport.pending && scoredExercise === transport.exercise;
    if (canSubmit) completedQualifyingScores = null;
    const previousQualifyingScores = [...progression.qualifyingScores];
    const advancement = canSubmit ?
      progression.submitExercise(result.score, scoredExercise) : null;
    const isMastered = advancement && !advancement.slowedDown && !advancement.memoryRestored && !scoredExercise.memoryActive && qualifiesForDetailedMastery({
      completedLevel: scoredExercise.level, maxLevel, nextLevel: progression.level, nextSpeed: advancement.nextSpeed, memoryStarted: advancement.memoryStarted,
    });
    let fanfareNotice = '';
    if (advancement && !advancement.slowedDown && !advancement.memoryRestored) {
      completedQualifyingScores = scoredExercise.memoryActive ? [result.score] : [...previousQualifyingScores, result.score];
      if (isMastered) fanfareNotice = playMasteryFanfare(scoredExercise);
      else if (scoredExercise.bars >= 4) audio.encourage('advance');
    } else if (canSubmit && result.score >= QUALIFYING_SCORE && scoredExercise.bars >= 4 &&
      (scoredExercise.nextSpeed != null || !scoredExercise.practiceOnly)) {
      audio.encourage('qualifying');
    }
    if (advancement?.memoryRestored) {
      queuePracticeChange(makeExercise(true));
      notify(`Below ${QUALIFYING_SCORE}%: one bar restored. ${advancement.hiddenBars} of ${scoredExercise.bars} bars remain hidden. Score ${QUALIFYING_SCORE}%+ to hide another bar.`);
    } else if (advancement?.slowedDown) {
      $('practice-speed').value = String(advancement.nextSpeed);
      queuePracticeChange(makeExercise(true));
      notify(`Let's ease the tempo: three-loop average below 60%. Speed drops to ${advancement.nextSpeed}% after one bar of clicks; density stays at level ${progression.level}.`);
    } else if (advancement) {
      const leveledUp = progression.level > scoredExercise.level;
      if (advancement.nextSpeed) $('practice-speed').value = String(advancement.nextSpeed);
      if (advancement.nextSpeed || leveledUp || advancement.hiddenBars != null) {
        queuePracticeChange(makeExercise(!leveledUp));
      }

      const advRes = recordAdvancementToMastery(mastery, {
        styleName: style.name,
        category: style.category || (style.demo ? 'Demo Style' : 'Imported Style'),
        ...masteryContext,
        completedLevel: scoredExercise.level,
        newLevel: progression.level,
        maxLevel,
        isMastered,
        speedLadderGraduated: Boolean(advancement.memoryMastered && advancement.nextSpeed === 125),
        memoryBars: advancement.hiddenBars || 0,
        memoryPassed: Boolean(scoredExercise.memoryActive && scoredExercise.hiddenBars > 0),
        memoryMastered: Boolean(advancement.memoryMastered),
        bonusMemoryMastered: Boolean(advancement.bonusMemoryMastered),
        randomHarmonyQualified: Boolean(scoredExercise.randomized && scoredExercise.bars >= 4 && scoredExercise.practiceSpeed >= 100),
        score: result.score,
        bpm: scoredExercise.playbackBpm,
      });
      mastery = advRes.mastery;
      persistMastery();
      unlockedTrophies.push(...advRes.unlocked);
      updateDensity();

      notify(advancement.memoryStarted ? `Level ${maxLevel} mastered ✓! Play by memory starts now: the last bar is hidden.${fanfareNotice}` :
        advancement.bonusMemoryMastered ? 'Bonus memory mastered! Keep playing entirely by memory at 125%.' :
        advancement.memoryMastered ? 'Entire pattern played by memory! 125% bonus speed starts after one bar of clicks, with every bar hidden.' :
        scoredExercise.memoryActive ? `${advancement.hiddenBars} of ${scoredExercise.bars} bars hidden. ${advancement.hiddenBars === scoredExercise.bars ? 'Pass the entire pattern by memory next!' : `Score ${QUALIFYING_SCORE}%+ to hide the next bar.`}` :
        advancement.nextSpeed ? `Congratulations! Three loops scored ${QUALIFYING_SCORE}% or higher at ${scoredExercise.practiceSpeed}%. Speed increases to ${advancement.nextSpeed}% after one bar of clicks, at level ${progression.level}. Keep playing!` :
        leveledUp ? `Congratulations! Three loops scored ${QUALIFYING_SCORE}% or higher. Level ${progression.level} starts after one bar of clicks. Keep playing!` :
        `Congratulations! Three loops scored ${QUALIFYING_SCORE}% or higher on the top level. Pattern mastered! Keep playing.`);
    }

    if (unlockedTrophies.length > 0) {
      const uniqueUnlocked = [...new Map(unlockedTrophies.map(t => [t.id, t])).values()];
      const names = uniqueUnlocked.map(t => `${t.icon} ${t.title}`).join(', ');
      notify(`${isMastered ? `${$('notice').textContent} ` : ''}🏆 Trophy unlocked: ${names}!`);
    }

    updateMasteryBadge();
    if ($('mastery-dialog')?.open) {
      renderMasteryDialog();
    }
    updateProgress();
  },
  onLoop: cycle => {
    notation.clearFeedback();
    if (exercise !== transport.exercise) {
      showPracticeChange(transport.exercise);
    }
    const score = transport.scores.get(transport.cycle);
    for (const note of score?.expected ?? []) {
      if (note.hit) notation.feedback(note.pitch, (note.time - score.startTime) / score.msPerTick, true, note.credit);
    }
    $('loop-count').textContent = `Loop ${cycle}`;
  },
  onError: reportError,
  onBeat: accent => audio.click(accent),
});

function showPracticeChange(nextExercise, cue = true) {
  const masteryBonus = exercise.level === exercise.maxLevel && exercise.practiceSpeed === 100 && nextExercise.practiceSpeed === 125;
  if (cue && !masteryBonus && nextExercise.playbackBpm !== exercise.playbackBpm) {
    audio.tempoChange(nextExercise.playbackBpm < exercise.playbackBpm ? 'down' : 'up');
  }
  exercise = nextExercise;
  if (notation.exercise?.target === exercise.target && notation.exercise?.backing === exercise.backing) {
    notation.updateMemory(exercise);
  } else notation.render(exercise, notationKey());
  lastPadKey = '';
  updateDensity();
  updateExerciseDescription();
  updateProgress();
}
function queuePracticeChange(nextExercise) {
  if (transport.loop && nextExercise.target === transport.exercise.target &&
      nextExercise.backing === transport.exercise.backing && nextExercise.playbackBpm === transport.bpm) {
    transport.updateMemory(nextExercise);
    showPracticeChange(nextExercise);
  } else if (transport.loop) transport.advanceExercise(nextExercise, nextExercise.playbackBpm);
  else showPracticeChange(nextExercise);
}
function stopPractice() {
  const pending = transport.pending;
  transport.stop();
  if (pending) showPracticeChange(pending, false);
}
function makeExercise(reusePattern = false) {
  const section = Number($('section').value);
  const full = reusePattern ? exercise :
    buildExercise(style, { section, bars: Number($('bars').value), trackId: $('focus').value, level: progression.level, harmony: randomizedHarmony });
  const normalBpm = Math.round(style.tempos.filter(t => t.tick <= style.sections[section].start).at(-1)?.bpm ?? 120);
  return practiceExercise(full, {
    bar: $('practice-bar').value === '' ? null : Number($('practice-bar').value),
    bpm: Number($('bpm').value), normalBpm, speed: Number($('practice-speed').value),
    memoryActive: progression.memoryActive, hiddenBars: progression.hiddenBars,
  });
}
function notationKey() {
  return randomizedHarmony ? $('harmony-key').value : style.key;
}
function playMasteryFanfare(scoredExercise) {
  let key = notationKey();
  if (key === 'Unknown') {
    const policy = sourcePolicy();
    const chord = inferChord([...scoredExercise.target, ...scoredExercise.backing].filter(note => note.part !== 'drums'));
    if (policy) key = sourceHarmony(policy).key;
    else if (chord) key = pitchName(60 + chord.root).replace(/\d+$/, '') + (chord.minor ? 'm' : '');
  }
  const unknown = key === 'Unknown';
  audio.masteryFanfare(masteryFanfarePitches(unknown ? 'C' : key));
  return unknown && audio.sfxType !== 'none' ? ' Key unavailable; fanfare played in C.' : '';
}
function sourcePolicy() {
  return style.sections[Number($('section').value)]?.channelPolicies?.[$('focus').value.split(':')[1]];
}
function updatePracticeBars() {
  const previous = $('practice-bar').value;
  $('practice-bar').replaceChildren(new Option('Full pattern', ''), ...Array.from({ length: Number($('bars').value) }, (_, i) => new Option(`Bar ${i + 1} only`, i)));
  if (previous !== '' && Number(previous) < Number($('bars').value)) $('practice-bar').value = previous;
}
function updateExerciseDescription() {
  $('target-description').textContent = `${exercise.groups.reduce((n, g) => n + g.pitches.length, 0)} target notes · ${exercise.meter.numerator}/${exercise.meter.denominator} · ${exercise.sourceBar ? `Pattern bar ${exercise.sourceBar} · ` : ''}${exercise.randomized ? 'Randomized harmony' : style.demo ? 'Demo arrangement' : 'Imported arrangement'}`;
  const policy = sourcePolicy();
  if (policy) {
    const rules = [...new Set(policy.ranges.map(range => `${['Root Trans', 'Root Fixed', 'Guitar'][range.ntr] ?? `NTR ${range.ntr}`} / ${range.ntt}`))];
    $('target-description').textContent += ` · Source ${sourceHarmony(policy).name} · ${rules.join(', ')}`;
  }
  $('practice-status').textContent = `${Math.round(exercise.playbackBpm * 10) / 10} BPM · ${exercise.practiceSpeed === 125 ? '125% bonus speed · ' : ''}${exercise.memoryActive ? `Play by memory · ${exercise.hiddenBars}/${exercise.bars} bars hidden · below ${QUALIFYING_SCORE}% restores one bar` : exercise.nextSpeed != null ? `${exercise.practiceSpeed}% · eligible for speed-up to ${exercise.nextSpeed}%` : exercise.practiceOnly ? 'Practice only — no level-up credit' : 'Full pattern · eligible for level-up'}`;
  $('open-harmony').textContent = randomizedHarmony ? `Chord progression: ${$('harmony-key').value} · Randomized` : 'Chord progression: Original';
  $('harmony-summary').textContent = exercise.chords.filter(Boolean).join(' → ') || 'No source chord available';
}
function resetProgress() {
  completedQualifyingScores = null;
  progression = new Progression(trackLayers().length);
  const saved = leafProgress(mastery, selectedMasteryContext());
  const savedLevel = Math.max(1, Math.min(progression.maxLevel, saved.highestLevel || 1));
  if (savedLevel > 1) progression.selectLevel(savedLevel);
  history = [];
  updateProgress();
}
function rebuild() {
  transport.stop();
  exercise = makeExercise();
  notation.render(exercise, notationKey());
  $('style-name').textContent = style.name;
  const policy = sourcePolicy();
  const showSource = !randomizedHarmony && style.key === 'Unknown' && policy;
  $('key-label').textContent = showSource ? 'SOURCE CHORD' : 'KEY SIGNATURE';
  $('key').textContent = showSource ? sourceHarmony(policy).name : notationKey();
  $('meter').textContent = `${exercise.meter.numerator}/${exercise.meter.denominator} time`;
  $('loop-count').textContent = 'Loop 1';
  updateExerciseDescription();
  $('beat-dots').replaceChildren(...Array.from({ length: exercise.meter.numerator }, () => document.createElement('i')));
  lastPadKey = '';
  updateDensity();
  updatePads();
  updatePiano();
  for (const pad of $('practice-pads').children) {
    pad.classList.toggle('sounding', litCounts.has(Number(pad.dataset.pitch)));
    pad.classList.toggle('held', inputNotes.has(Number(pad.dataset.pitch)));
  }
  updateProgress();
  const rating = currentDifficulty.sections[Number($('section').value)].tracks.find(track => track.id === $('focus').value);
  $('track-difficulty').textContent = `Track: ${difficultyLabel(rating)} · ${rating.details.join(' · ')} · Full-density source pattern`;
}
function setStyle(next, { remember = true, source = null } = {}) {
  stopAudition();
  const difficulty = parsedDifficulties.get(next) ??
    (next.difficultyAnalysis?.version === DIFFICULTY_VERSION ? next.difficultyAnalysis.profile : analyzeDifficulty(next));
  const firstPlayable = difficulty.sections.find(section => section.tracks.length);
  if (!firstPlayable) throw new Error('This style has no playable notes in its sections.');
  style = next;
  currentDifficulty = difficulty;
  $('style-difficulty').textContent = difficultyLabel(difficulty);
  $('style-difficulty').title = 'Recurring groove at source density; harder fills shown separately.';
  if ($('style-dialog').open) renderDifficultyBreakdown(difficulty, next.name);
  $('section').replaceChildren(...style.sections.map((s, i) => {
    const option = new Option(`${s.name} · ${difficultyLabel(difficulty.sections[i])}`, i);
    option.disabled = !difficulty.sections[i].tracks.length;
    return option;
  }));
  $('section').value = String(firstPlayable.index);
  updateTracks('');
  currentMasteryCatalog = masteryCatalog(style);
  randomizedHarmony = initialHarmony(style, Number($('bars').value));
  $('harmony-key').value = randomizedHarmony ? 'C' :
    style.key === 'Unknown' ? (sourcePolicy() ? sourceHarmony(sourcePolicy()).key : 'C') : style.key;
  const start = style.sections[firstPlayable.index].start;
  $('bpm').value = Math.round(style.tempos.filter(t => t.tick <= start).at(-1)?.bpm ?? 120);
  $('practice-bar').value = '';
  $('practice-speed').value = '100';
  updatePracticeBars();
  resetProgress();
  rebuild();
  if ($('mastery-dialog').open) renderMasteryDialog();
  if (remember) {
    const key = source ? styleEntryKey(source) : next.styleBrowserKey ??
      styleEntryKey({ name: next.name, category: next.demo ? 'Demo Style' : 'Imported Style' });
    next.styleBrowserKey = key;
    const updated = [key, ...recentStyles.filter(previous => previous !== key)].slice(0, 10);
    try { recentStyles = rememberRecentStyle(recentStyles, key); }
    catch (error) {
      recentStyles = updated;
      reportError(new Error(`Style loaded, but recent history could not be saved: ${error.message}`));
    }
    if ($('style-dialog').open) refreshStyleBrowser();
    styleSelection++;
    const snapshot = structuredClone(next);
    snapshot.difficultyAnalysis = { version: DIFFICULTY_VERSION, profile: difficulty };
    lastStyleSave = lastStyleSave.then(() => saveLastStyle(snapshot)).catch(error => {
      console.warn(error);
      notify(`Style is loaded, but could not be remembered for next visit: ${error.message}`, true);
    });
  }
}
async function restoreLastPracticeStyle() {
  const selection = styleSelection;
  const request = startRequest;
  try {
    const saved = await readLastStyle();
    if (!saved || selection !== styleSelection || request !== startRequest || busy || transport.mode !== 'stop') return;
    buildExercise(saved);
    setStyle(saved, { remember: false });
    notify(`Welcome back! Restored ${saved.name}. Choose Play, Step or Record when ready.`);
  } catch (error) {
    if (selection === styleSelection) {
      reportError(new Error(`Could not restore the last style. Load it again from style: ${error.message}`));
    }
  }
}
function updateTracks(preferred = $('focus').value) {
  const section = currentDifficulty.sections[Number($('section').value)];
  const tracks = section.tracks;
  $('focus').replaceChildren(...tracks.map(track => new Option(`${track.name} · ${difficultyLabel(track)}`, track.id)));
  $('focus').value = tracks.find(track => track.id === preferred)?.id ?? tracks[0]?.id ?? '';
}
function trackLayers() {
  const track = styleTracks(style).find(track => track.id === $('focus').value);
  if (!track) throw new Error('Select a playable track from this style.');
  return practiceLayers(track);
}

function masteryCatalog(source) {
  const tracks = styleTracks(source);
  const leaves = source.sections.flatMap((section, sectionIndex) => {
    const sectionNotes = source.notes.filter(note => note.tick >= section.start && note.tick < section.end);
    const active = new Set(sectionNotes.map(trackIdOf));
    return tracks.filter(track => active.has(track.id)).map(track => ({
      sectionIndex,
      sectionName: section.name,
      trackId: track.id,
      trackName: track.name,
      family: track.part,
      styleParts: [...new Set(sectionNotes.filter(note => trackIdOf(note) === track.id)
        .map(note => stylePartOf(note, source.sourceType)))],
      maxLevel: LAYERS[track.part].length,
    }));
  });
  return {
    styleName: source.name,
    category: source.category || (source.demo ? 'Demo Style' : 'Imported Style'),
    leaves,
  };
}

function selectedMasteryContext() {
  const sectionIndex = Number($('section').value);
  return {
    styleName: style.name,
    sectionIndex,
    sectionName: style.sections[sectionIndex]?.name || '',
    trackId: $('focus').value,
  };
}

function persistMastery() {
  if (progressAccount && progressSync) {
    try { progressSync.save(mastery); }
    catch (error) { reportError(new Error(`Could not save account progress: ${error.message}`)); }
    return;
  }
  if (saveMastery(mastery)) {
    masterySaveFailed = false;
    return;
  }
  if (!masterySaveFailed) {
    masterySaveFailed = true;
    notify('Mastery progress is available for this session but could not be saved in this browser.', true);
  }
}
function updateDensity() {
  const layers = trackLayers();
  const saved = leafProgress(mastery, selectedMasteryContext());
  const unlockedLevel = Math.max(1, saved.highestLevel);
  $('level-badge').textContent = `LEVEL ${progression.level} / ${layers.length}`;
  $('density-name').textContent = exercise?.memoryActive ? 'Play by memory' : layers[progression.level - 1];
  $('layers').replaceChildren(...layers.map((layer, i) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `layer ${i + 1 <= unlockedLevel ? 'unlocked' : ''} ${i + 1 === progression.level ? 'current' : ''}`;
    const completed = i + 1 < saved.highestLevel || saved.mastered;
    element.title = `Select level ${i + 1} — ${layer}${completed ? ' · mastered' : ''}. Skip ahead for the same credit at full-pattern, normal-tempo settings.`;
    element.setAttribute('aria-label', `Select level ${i + 1}: ${layer}${completed ? ' (mastered)' : ''}`);
    element.setAttribute('aria-pressed', String(i + 1 === progression.level));
    element.disabled = busy || transport.mode !== 'stop';
    element.addEventListener('click', () => {
      if (busy || transport.mode !== 'stop') return;
      try {
        progression.selectLevel(i + 1);
        completedQualifyingScores = null;
        history = [];
        rebuild();
        notify(`Level ${i + 1} selected. Skip ahead for the same credit: record three full-pattern loops at ${QUALIFYING_SCORE}% or higher at normal tempo to ${i + 1 === layers.length ? 'master this part' : 'pass this level and the easier levels'}. Qualifying-loop count reset.`);
      } catch (error) { reportError(error); }
    });
    element.innerHTML = `<span>${completed ? '✓' : String(i + 1).padStart(2, '0')}</span>`;
    const label = document.createElement('b');
    label.textContent = `Level ${i + 1}`;
    element.append(label);
    return element;
  }));
}
function updateProgress() {
  const result = history.at(-1);
  $('accuracy').innerHTML = result ? `${Math.round(result.score)}<small>%</small>` : '—<small>%</small>';
  $('score-status').textContent = result ? result.score >= QUALIFYING_SCORE ? 'Right in the pocket.' : 'Every loop is a fresh start.' : 'Your next personal best awaits';
  const closeHits = result?.inputs.filter(input => input.credit === .5).length ?? 0;
  $('score-detail').textContent = result ? `${result.hits} / ${result.total} notes · ${result.hits - closeHits} perfect · ${closeHits} close · ${result.extra} extra · Loop ${result.loop}` : 'Record a loop to see your accuracy.';
  if (!result) {
    $('score-diagnostic').textContent = 'Pitch and timing feedback appears after each recorded loop.';
  } else if (!result.inputs.length) {
    $('score-diagnostic').textContent = 'No note-on input reached this loop. Check the MIDI input port and play after the count-in.';
  } else {
    const pitchMisses = result.inputs.filter(input => input.feedback.reason === 'pitch').length;
    const timingMisses = result.inputs.filter(input => input.feedback.reason === 'timing');
    const duplicates = result.inputs.filter(input => input.feedback.reason === 'duplicate').length;
    const pitches = [...new Set(result.inputs.map(input => input.pitch))].sort((a, b) => a - b);
    const details = [`Received ${result.inputs.length} presses (MIDI ${pitches.join(', ')})`];
    if (pitchMisses) details.push(`${pitchMisses} wrong-pitch presses — check your Launchpad layout/octave`);
    if (timingMisses.length) {
      const median = timingMisses.map(input => input.feedback.offsetMs).sort((a, b) => a - b)[Math.floor(timingMisses.length / 2)];
      details.push(`${timingMisses.length} timing misses (median ${Math.round(Math.abs(median))} ms ${median < 0 ? 'early' : 'late'})`);
    }
    if (duplicates) details.push(`${duplicates} repeated presses`);
    $('score-diagnostic').textContent = details.join(' · ');
  }
  const qualifyingScores = completedQualifyingScores ?? progression.qualifyingScores;
  const count = qualifyingScores.length;
  const required = exercise?.memoryActive ? 1 : 3;
  const progressText = `${count}/3 loops at ${QUALIFYING_SCORE}%+ (not necessarily consecutive)`;
  $('streak-label').textContent = exercise?.memoryActive ?
    `Each ${QUALIFYING_SCORE}%+ loop hides one bar; below ${QUALIFYING_SCORE}% restores one${exercise.hiddenBars === exercise.bars ? exercise.practiceSpeed === 125 ? ' · bonus memory challenge' : ' · pass to reach 125% bonus speed' : ''}` :
    completedQualifyingScores ? `${progressText} · achievement complete` :
    exercise?.nextSpeed != null ? `${progressText} · increase speed to ${exercise.nextSpeed}%` :
    exercise?.practiceOnly ? 'Practice only — these scores do not count toward level-up' :
    `${progressText} · ${progression.level === progression.maxLevel ? 'master this pattern' : 'advance'}`;
  $('streak').replaceChildren(...Array.from({ length: required }, (_, i) => {
    const dot = document.createElement('i');
    if (i < qualifyingScores.length) {
      const score = qualifyingScores[i];
      dot.className = 'filled pass';
      dot.title = `Qualifying loop ${i + 1}: ${Math.round(score)}%`;
    }
    return dot;
  }));
  $('streak').classList.toggle('complete', count >= required);
  $('streak').setAttribute('role', 'img');
  $('streak').setAttribute('aria-label', `${Math.min(count, required)} of ${required} qualifying loops`);
  $('score-history').replaceChildren(...history.map(r => {
    const span = document.createElement('span');
    span.textContent = `${Math.round(r.score)}%${r.score >= 100 ? ' ⭐' : ''}${r.tempoEligible ? ` · ${r.speed}% speed` : r.practiceOnly ? ' · drill' : ''}`;
    span.title = `Loop ${r.loop}: ${r.hits} of ${r.total}, ${r.extra} extra`;
    if (r.score >= 100) span.className = 'pass perfect';
    else if (r.score >= QUALIFYING_SCORE) span.className = 'pass';
    return span;
  }));
}
function updateTransport() {
  const mode = transport.mode;
  if (mode === 'stop' && progressRestorePending) {
    progressRestorePending = false;
    resetProgress();
    rebuild();
    return;
  }
  updateProgressAccount();
  for (const button of $('layers').children) button.disabled = busy || mode !== 'stop';
  if (mode === 'stop') $('loop-count').textContent = 'Loop 1';
  for (const name of ['play', 'step', 'record', 'stop']) {
    $(name).setAttribute('aria-pressed', String(mode === name));
    $(name).classList.toggle('active', mode === name);
  }
  $('status-dot').className = `status-dot ${mode}`;
  const labels = { stop: 'Ready when you are', play: 'Listen mode', step: 'Step mode', record: 'Record mode' };
  $('mode-label').textContent = labels[mode];
  $('mode-description').textContent = transport.waiting ? 'Waiting for your notes' :
    mode === 'record' ? `Target muted · ±${TIMING_TOLERANCE_MS} ms timing window` :
    mode === 'play' ? 'Listen to the target and follow the score' :
    mode === 'step' ? 'Your notes move the music forward' : 'Choose a mode below to begin';
  if (transport.solo) $('mode-description').textContent += ' · Solo: backing muted';
  $('solo').disabled = busy || mode !== 'stop';
  $('restore-chords').disabled = busy || mode !== 'stop' || randomizedHarmony === null;
  $('transport-caption').textContent = { stop: 'Start with a little listening.', play: 'Get to know the groove.', step: 'Take it one shape at a time.', record: 'You have the lead now.' }[mode];
  for (const id of ['focus', 'bars', 'section', 'bpm', 'style-file', 'demo', 'sf-file', 'preview', 'practice-bar', 'practice-speed', 'library-style', 'load-local-font', 'click', 'click-sound', 'sfx-type', 'harmony-key', 'randomize-chords', 'open-style-folder', 'restore-style-folder', 'forget-style-folder', 'style-folder-files']) $(id).disabled = busy || mode !== 'stop';
  $('load-style').disabled = busy || mode !== 'stop' || !$('library-style').value ||
    Boolean(entryDifficulties.get(styleEntries[Number($('library-style').value)])?.error);
  for (const button of document.querySelectorAll('.mastery-load-style')) {
    button.disabled = busy || mode !== 'stop' || button.dataset.available !== 'true';
  }
  for (const select of document.querySelectorAll('.mastery-style-actions select')) {
    select.disabled = busy || mode !== 'stop';
  }
  for (const button of document.querySelectorAll('.style-result')) {
    button.disabled = busy || mode !== 'stop' || button.dataset.ready !== 'true';
  }
  $('test-led').disabled = busy || mode !== 'stop';
  $('connect-midi').disabled = busy;
  $('midi-input').disabled = busy;
  $('clear-sounds').disabled = busy || mode !== 'stop';
  if (!busy && midiReconnectRequested) void autoReconnectMidi();
}
function updateDevices() {
  for (const [id, ports, current, placeholder] of [
    ['midi-input', controller.access?.inputs, controller.input, 'On-screen only'],
    ['midi-output', controller.access?.outputs, controller.output, 'Off'],
  ]) {
    $(id).replaceChildren(new Option(placeholder, ''), ...[...(ports?.values() ?? [])]
      .filter(p => p.state === 'connected').map(p => new Option(p.name || 'MIDI device', p.id)));
    $(id).value = current?.id ?? '';
  }
  $('input-status').textContent = controller.input ? 'MIDI CONNECTED' : 'NO MIDI INPUT';
  $('connect-midi').textContent = controller.access ? 'Refresh MIDI' : 'Connect MIDI';
}
function currentGroup() {
  if (!exercise) return null;
  if (transport.waiting) return transport.waiting.group;
  if (transport.mode === 'stop') return exercise.groups[0];
  const tick = Math.max(0, (performance.now() - transport.origin - transport.cycle * transport.duration) / transport.msPerTick);
  return targetGroupAt(exercise.groups, tick, TIMING_TOLERANCE_MS / transport.msPerTick);
}
function updatePiano() {
  if (memoryBarHidden(exercise, transport.waiting?.group.tick ?? transport.heardPosition()) && litCounts.size) {
    litCounts.clear();
    controller.clear();
  }
  piano.update(pianoTargets(exercise, {
    mode: transport.mode, tick: transport.heardPosition(), waiting: transport.waiting,
    countIn: transport.mode === 'record' && performance.now() - transport.latencyMs < transport.origin,
  }), transport.held);
}
function updatePads() {
  const group = currentGroup();
  const padGroup = exercise.memoryActive ? {
    pitches: [...new Set(exercise.target.map(note => note.pitch))].sort((a, b) => a - b), notes: exercise.target,
  } : group;
  const key = padGroup ? `${padGroup.pitches.join(',')}:${padGroup.notes.map(n => n.part).join(',')}` : '';
  $('target-hint').textContent = memoryBarHidden(exercise, transport.waiting?.group.tick ?? transport.heardPosition()) ? 'Play by memory' : transport.waiting ? 'Your turn — play this shape' :
    transport.mode === 'record' && performance.now() < transport.origin ? 'Count-in — get ready' : 'Upcoming target shape';
  if (key === lastPadKey && $('practice-pads').childElementCount) return;
  // Never replace a held button: its release must still reach the original pitch.
  if (pointerNotes.size || pressedKeys.size) return;
  lastPadKey = key;
  $('practice-pads').replaceChildren(...(padGroup?.pitches ?? []).map((pitch, i) => {
    const button = document.createElement('button');
    button.className = 'note-pad';
    button.dataset.pitch = pitch;
    const drum = padGroup.notes.some(n => n.pitch === pitch && n.part === 'drums');
    const drumName = drum ? drumNotation(pitch).name : null;
    button.setAttribute('aria-label', `Play ${drumName ?? pitchName(pitch)}, MIDI note ${pitch}`);
    button.innerHTML = `<b>${drum ? drumName ?? 'Drum' : pitchName(pitch)}</b><small>MIDI ${pitch}</small><kbd>${shortcuts[i] ?? '·'}</kbd>`;
    button.addEventListener('pointerdown', e => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      pointerNotes.set(e.pointerId, pitch);
      void playInput(pitch, true);
    });
    const release = e => {
      const held = pointerNotes.get(e.pointerId);
      if (held !== undefined) { pointerNotes.delete(e.pointerId); handleInput(held, false); }
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
        e.preventDefault();
        pressedKeys.set(e.code, pitch);
        void playInput(pitch, true);
      }
    });
    button.addEventListener('keyup', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pressedKeys.delete(e.code); handleInput(pitch, false); }
    });
    return button;
  }));
}
function playInput(pitch, on) {
  try {
    handleInput(pitch, on);
  }
  catch (error) { reportError(error); }
}
async function withReadiness(kind, action) {
  const state = readiness[kind];
  if (!state.pending) state.error = null;
  state.pending++;
  updateReadiness();
  try { return await action(); }
  catch (error) {
    if (error.name !== 'AbortError') state.error = error;
    throw error;
  } finally {
    state.pending--;
    updateReadiness();
  }
}
function resumeAudio() {
  return withReadiness('audio', () => audio.resume());
}
function autoReconnectMidi() {
  if (controller.access) {
    midiReconnectRequested = false;
    return midiAutoReconnecting;
  }
  if (busy || midiAutoReconnecting) {
    midiReconnectRequested = true;
    return midiAutoReconnecting;
  }
  midiReconnectRequested = false;
  midiAutoReconnecting = withReadiness('midi', () => controller.autoReconnect())
    .catch(reportError).finally(() => {
      midiAutoReconnecting = null;
      if (midiReconnectRequested) void autoReconnectMidi();
    });
  return midiAutoReconnecting;
}
function prepareInputAudio() {
  if (inputAudioPreparation) return inputAudioPreparation;
  inputAudioPreparation = withReadiness('audio', async () => {
    let ownsBusy = false;
    try {
      const resumed = resumeAudio();
      if (audio.context.state === 'suspended') {
        notify('Click or tap the page once to enable audio for your MIDI controller.');
      }
      await resumed;
      await libraryReady;
      if (libraryFailure && audio.soundfont === null && !$('preview').checked) throw libraryFailure;
      if (library.edition === 'public' && audio.soundfont === null && !$('preview').checked && !savedStarterAvailable) {
        showSoundSetup(null);
        return;
      }
      if (!busy && audio.soundfont === null && !$('preview').checked) {
        ownsBusy = true;
        busy = true;
        updateTransport();
      }
      await ensureAudio();
      for (const [pitch, note] of pendingInputNotes) {
        inputNotes.set(pitch, note);
        audio.on(note);
      }
      pendingInputNotes.clear();
      if (transport.mode === 'stop') notify(`Sounds ready. Play your MIDI controller.${starterWarning ? ` ${starterWarning}` : ''}`, Boolean(starterWarning));
    } finally {
      if (ownsBusy) {
        busy = false;
        updateTransport();
      }
    }
  }).catch(error => {
    if (error.name === 'AbortError') notify('Sound loading cancelled.');
    else reportError(error);
  }).finally(() => { inputAudioPreparation = null; });
  return inputAudioPreparation;
}
function unlockPendingInputAudio() {
  if (inputAudioPreparation && audio.context?.state === 'suspended') {
    void resumeAudio().catch(reportError);
  }
}
document.addEventListener('pointerdown', unlockPendingInputAudio, true);
document.addEventListener('keydown', unlockPendingInputAudio, true);
function handleInput(pitch, on, velocity = 90, timestamp = performance.now()) {
  if (pitch === null) {
    for (const note of inputNotes.values()) audio.off(note);
    inputNotes.clear();
    pendingInputNotes.clear();
    transport.held.clear();
    $('received-note').textContent = 'Input port changed. Waiting for a note…';
    $('input-feedback').textContent = 'Match the exact MIDI note numbers shown on the target pads.';
    updatePiano();
    return;
  }
  if (on && (!audio.context || audio.context.state === 'suspended') && (audio.soundfont !== null || audio.preview)) {
    void resumeAudio().catch(reportError);
  }
  const group = currentGroup();
  const result = transport.input(pitch, on, timestamp);
  if (on && result !== null && (result !== true || transport.mode !== 'record' || transport.feedback.targetCycle === transport.cycle)) {
    const tick = transport.mode === 'record' && result === true ? transport.feedback.targetTick :
      transport.mode === 'step' ? group?.tick ?? transport.position :
        ((timestamp - transport.latencyMs - transport.origin) % transport.duration + transport.duration) % transport.duration / transport.msPerTick;
    notation.feedback(pitch, tick, result === true, transport.mode === 'record' ? transport.feedback.credit : 1);
  }
  if (on) {
    $('received-note').textContent = `Received ${pitchName(pitch)} · MIDI ${pitch} · velocity ${velocity}`;
    const feedback = transport.mode === 'record' ? transport.feedback : null;
    const hiddenTarget = memoryBarHidden(exercise, transport.waiting?.group.tick ?? transport.heardPosition());
    const expected = hiddenTarget ? [] : feedback?.expectedPitches.length ? feedback.expectedPitches : group?.pitches ?? [];
    const shape = expected.map(p => `${pitchName(p)} (${p})`).join(' + ');
    $('input-feedback').classList.toggle('input-miss', result === false);
    if (feedback?.reason === 'hit') {
      $('input-feedback').textContent = `${feedback.credit === .5 ? 'Close · half credit' : 'Perfect · full credit'} · ${Math.round(Math.abs(feedback.offsetMs))} ms ${feedback.offsetMs < 0 ? 'early' : 'late'}`;
    } else if (feedback?.reason === 'timing') {
      $('input-feedback').textContent = `Correct pitch, but ${Math.round(Math.abs(feedback.offsetMs))} ms ${feedback.offsetMs < 0 ? 'early' : 'late'} · required ±${TIMING_TOLERANCE_MS} ms`;
    } else if (feedback?.reason === 'duplicate') {
      $('input-feedback').textContent = 'This note was already matched. Repeated presses count as extra notes.';
    } else if (feedback?.reason === 'count-in') {
      $('input-feedback').textContent = 'Count-in — this press is not scored yet.';
    } else {
      $('input-feedback').textContent = hiddenTarget ? 'Play by memory — target notes are hidden.' :
        `${expected.includes(pitch) ? 'Pitch is in the target shape' : 'Different pitch'} · target ${shape || 'none'}`;
    }
  }
  if (on && !inputNotes.has(pitch)) {
    const selected = style.sections[Number($('section').value)];
    const source = group?.notes[0] ?? style.notes.find(n => trackIdOf(n) === $('focus').value && selected && n.tick >= selected.start && n.tick < selected.end) ??
      style.notes.find(n => trackIdOf(n) === $('focus').value);
    const note = monitorNote(pitch, velocity, source ? { ...source, part: source.part ?? partOf(source) } : null);
    if (audio.soundfont !== null || audio.preview) {
      inputNotes.set(pitch, note);
      audio.on(note);
    } else {
      pendingInputNotes.set(pitch, note);
      $('input-feedback').textContent += ' · Preparing sounds…';
      void prepareInputAudio();
    }
  } else if (!on) {
    const note = inputNotes.get(pitch);
    if (note) audio.off(note);
    inputNotes.delete(pitch);
    pendingInputNotes.delete(pitch);
  }
  for (const pad of $('practice-pads').children) {
    if (Number(pad.dataset.pitch) === pitch) {
      pad.classList.toggle('held', on);
      pad.classList.toggle('incorrect', on && result === false);
    }
  }
  updatePiano();
}
async function ensureAudio() {
  return withReadiness('audio', async () => {
    await libraryReady;
    if (libraryFailure && audio.soundfont === null && !$('preview').checked) throw libraryFailure;
    await resumeAudio();
    audio.preview = $('preview').checked;
    if (!$('preview').checked && audio.soundfont === null) {
      await loadLocalFont();
    }
  });
}
async function loadLocalFont() {
  if (localFontLoading) return localFontLoading;
  const loading = withReadiness('audio', performLocalFontLoad);
  localFontLoading = loading;
  try { return await loading; }
  finally { if (localFontLoading === loading) localFontLoading = null; }
}
async function performLocalFontLoad() {
  await libraryReady;
  if (libraryFailure) throw libraryFailure;
  if (library.edition === 'public') return await loadStarterFont();
  $('audio-detail').textContent = 'Loading local SoundFont (~340 MiB)…';
  notify('Loading your local JJazzLab SoundFont. The first load may take a few seconds.');
  try {
    const response = await fetch(assetUrl(localFontUrl));
    if (!response.ok) throw new Error(`Local SoundFont could not be loaded (HTTP ${response.status}). Load your own .sf2 or choose Preview synth.`);
    await audio.loadSoundfont(await response.arrayBuffer());
    soundfontName = library.soundfonts[0]?.name ?? 'JJazzLab SoundFont';
    $('preview').checked = false;
    audio.preview = false;
    $('audio-status').textContent = soundfontName;
    $('audio-detail').textContent = 'FluidSynth / WebAssembly · General MIDI';
  } catch (error) {
    $('audio-detail').textContent = 'Local SoundFont load failed — retry or load a .sf2 file.';
    throw error;
  }
}

async function loadStarterFont() {
  const font = library.soundfonts[0];
  if (!font?.sha256 || !font.version) throw new Error('The starter SoundFont catalog is incomplete.');
  const controller = new AbortController();
  soundLoad = controller;
  const { signal } = controller;
  $('cancel-sounds').hidden = false;
  $('sound-progress').hidden = false;
  $('sound-progress').removeAttribute('value');
  let warning = '';
  try {
    let buffer;
    try { buffer = await readSavedSounds(font); }
    catch (error) { console.warn(error); warning = `Browser storage unavailable: ${error.message}. Sounds will work for this session only.`; }
    signal.throwIfAborted();
    if (buffer) {
      try { await validateStarter(buffer, font); }
      catch (error) {
        console.warn(error);
        notify('Saved starter sounds failed validation. Downloading a fresh copy.', true);
        buffer = null;
        savedStarterAvailable = false;
        try { await clearSavedSounds(); }
        catch (storageError) { console.warn(storageError); warning = `Could not remove corrupt saved sounds: ${storageError.message}`; }
      }
    }
    const cached = Boolean(buffer);
    if (!buffer) {
      $('audio-detail').textContent = 'Downloading starter sounds (~31 MiB)…';
      buffer = await downloadSounds(assetUrl(font.url), signal, (bytes, total) => {
        $('sound-progress').max = total || 32319396;
        $('sound-progress').value = bytes;
        $('audio-detail').textContent = `Downloading starter sounds: ${(bytes / 1048576).toFixed(1)} MiB${total ? ` / ${(total / 1048576).toFixed(1)} MiB` : ''}`;
      });
      await validateStarter(buffer, font);
    }
    signal.throwIfAborted();
    $('audio-detail').textContent = 'Starting FluidSynth…';
    await audio.loadSoundfont(buffer);
    soundfontName = font.name;
    audio.preview = false;
    $('preview').checked = false;
    $('audio-status').textContent = soundfontName;
    $('audio-detail').textContent = 'FluidSynth / WebAssembly · General MIDI';
    signal.throwIfAborted();
    if (!cached && !warning) {
      try { await saveSounds(font, buffer); savedStarterAvailable = true; }
      catch (error) { console.warn(error); warning = `Sounds loaded, but could not be saved in this browser: ${error.message}. They will need loading again next visit.`; }
    }
    $('cache-status').textContent = warning || 'Starter sounds saved in this browser. Browser settings or storage cleanup may remove them.';
    starterWarning = warning;
    return warning;
  } catch (error) {
    $('audio-detail').textContent = audio.soundfont !== null ? 'Previously loaded sounds remain ready.' :
      error.name === 'AbortError' ? 'Sound loading cancelled. Retry, load your own .sf2, or choose Preview synth.' :
        'Starter sound loading failed. Retry, load your own .sf2, or choose Preview synth.';
    throw error;
  } finally {
    if (soundLoad === controller) soundLoad = null;
    $('cancel-sounds').hidden = true;
    $('sound-progress').hidden = true;
  }
}

function showSoundSetup(mode) {
  pendingMode = mode;
  $('starter-guide').textContent = `Choose sounds ${mode ? `to begin ${mode.toUpperCase()}` : 'to hear your MIDI controller'}. Load starter sounds (~31 MiB) once and save them in this browser, load your own .sf2, or explicitly choose Preview synth. No files need moving.`;
  if (!$('devices-dialog').open) $('open-devices').click();
  $('load-local-font').focus();
  notify('Choose starter sounds, your own .sf2, or Preview synth to begin.');
}

function resumePendingMode() {
  const mode = pendingMode;
  pendingMode = null;
  if (mode) {
    if ($('devices-dialog').open) $('devices-dialog').close();
    void start(mode);
  } else if (pendingInputNotes.size) {
    void prepareInputAudio();
  }
}

function renderStyleLibrary() {
  styleEntries = [...library.styles, ...folderEntries];
  const groups = new Map();
  styleEntries.forEach((entry, index) => {
    if (!groups.has(entry.category)) {
      const group = document.createElement('optgroup');
      group.label = entry.category;
      groups.set(entry.category, group);
    }
    const cached = entryDifficulties.get(entry);
    const option = new Option(`${entry.name} · ${cached?.profile ? difficultyLabel(cached.profile) : 'Rating pending'}`, String(index));
    option.dataset.styleName = entry.name;
    groups.get(entry.category).append(option);
  });
  $('library-style').replaceChildren(new Option('Choose a style…', ''), ...groups.values());
  $('library-style').closest('label').hidden = styleEntries.length === 0;
  $('library-style').closest('label').classList.add('legacy-style-select');
  $('load-style').hidden = styleEntries.length === 0;
  if ($('mastery-dialog').open) renderMasteryDialog();
  $('library-difficulty').replaceChildren();
  refreshStyleBrowser();
  updateTransport();
  if ($('style-dialog').open) void rateStyleLibrary();
}

const entryDifficulties = new WeakMap();
const parsedDifficulties = new WeakMap();
let difficultyRequest = 0;
let currentDifficulty;
let cacheWarning = false;

async function analyzeStyleEntry(entry) {
  let cached = entryDifficulties.get(entry);
  if (!cached) {
    cached = {};
    entryDifficulties.set(entry, cached);
  }
  if (cached.profile) {
    if (!entry.handle) return cached;
    const file = await entry.handle.getFile();
    if (cached.revision === `${file.size}:${file.lastModified}`) return cached;
  }
  if (cached.pending) return cached.pending;
  cached.pending = (async () => {
    const data = await readStyleEntry(entry);
    await difficultyForData(data, cached);
    cached.error = null;
    return cached;
  })();
  try { return await cached.pending; }
  finally { cached.pending = null; }
}

function reportAnalysisCacheError(error) {
  console.warn('Style difficulty cache unavailable:', error);
  if (!cacheWarning) {
    cacheWarning = true;
    notify(`Difficulty works for this visit but could not be cached: ${error.message}`, true);
  }
}

async function readParsedStyle(entry) {
  let cached = entryDifficulties.get(entry);
  if (!cached) { cached = {}; entryDifficulties.set(entry, cached); }
  try {
    const data = await readStyleEntry(entry);
    const next = parseMidi(data.buffer, data.name);
    const profile = await difficultyForData(data, cached, next);
    parsedDifficulties.set(next, profile);
    return next;
  } catch (error) {
    cached.error = error;
    cached.profile = null;
    refreshStyleBrowser();
    if ($('mastery-dialog').open) renderMasteryDialog();
    throw error;
  }
}

async function difficultyForData(data, cached, parsed) {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data.buffer))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  const key = `${DIFFICULTY_VERSION}:${hash}:${data.name}`;
  if (cached.key === key && cached.profile) {
    cached.revision = data.revision;
    return cached.profile;
  }
  let profile;
  try { profile = await readStyleAnalysis(key); }
  catch (error) { reportAnalysisCacheError(error); }
  if (!profile) {
    const next = parsed ?? parseMidi(data.buffer, data.name);
    buildExercise(next);
    profile = analyzeDifficulty(next);
    try { await saveStyleAnalysis(key, profile); }
    catch (error) { reportAnalysisCacheError(error); }
  }
  cached.profile = profile;
  cached.revision = data.revision;
  cached.key = key;
  cached.error = null;
  return profile;
}

function renderDifficultyBreakdown(profile, name) {
  const heading = document.createElement('h3');
  heading.textContent = `${name} · ${difficultyLabel(profile)}`;
  const explanation = document.createElement('p');
  explanation.textContent = 'Recurring Main-section groove at full source density, with harder fills separate. Tiny performance offsets are grouped; swing/triplets use their musical subdivision. Tempo and coordination provide context, not extra difficulty points.';
  const sections = profile.sections.map(section => {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `${section.name} · ${difficultyLabel(section)}`;
    details.append(summary);
    const parts = document.createElement('p');
    parts.textContent = Object.entries(STYLE_PARTS).filter(([part]) => section.parts[part].level !== null)
      .map(([part, label]) => `${label}: ${difficultyLabel(section.parts[part])}`).join(' · ') || 'No playable notes in this section.';
    details.append(parts);
    for (const track of section.tracks) {
      const row = document.createElement('div');
      row.className = 'difficulty-track';
      const title = document.createElement('strong');
      title.textContent = `${track.name} · ${difficultyLabel(track)}`;
      const context = document.createElement('span');
      context.textContent = `${track.parts.map(part => STYLE_PARTS[part]).join(' / ')} · ${track.details.join(' · ')}`;
      row.append(title, context);
      details.append(row);
    }
    return details;
  });
  $('library-difficulty').replaceChildren(heading, explanation, ...sections);
}

async function rateStyleLibrary() {
  const request = ++difficultyRequest;
  const entries = [...styleEntries];
  const jobs = entries.map((entry, index) => ({ entry, index }))
    .sort((a, b) => Number(Boolean(b.entry.file || b.entry.handle)) - Number(Boolean(a.entry.file || a.entry.handle)));
  const options = new Map([...$('library-style').options].map(option => [option.value, option]));
  let cursor = 0;
  let completed = 0;
  let failed = 0;
  let lastRender = 0;
  const work = async () => {
    while (cursor < entries.length && request === difficultyRequest && $('style-dialog').open) {
      const { entry, index } = jobs[cursor++];
      try {
        await analyzeStyleEntry(entry);
      } catch (error) {
        console.warn(`Difficulty unavailable for ${entry.name}:`, error);
        entryDifficulties.get(entry).error = error;
        entryDifficulties.get(entry).profile = null;
      }
      if (request !== difficultyRequest) return;
      const cached = entryDifficulties.get(entry);
      const option = options.get(String(index));
      if (option) {
        option.textContent = `${entry.name} · ${cached.profile ? difficultyLabel(cached.profile) : 'Difficulty unavailable'}`;
        option.title = cached.error?.message || 'Full-density source rhythm';
        option.disabled = Boolean(cached.error);
      }
      if (cached.error) failed++;
      completed++;
      $('difficulty-status').textContent = `Ready ${completed - failed} / ${entries.length} styles. Analysis cached locally.${failed ? ` ${failed} sources could not be rated; select one for its error details.` : ''}${cacheWarning ? ' Persistent cache unavailable; using session ratings.' : ''}`;
      if (performance.now() - lastRender >= 120) {
        refreshStyleBrowser();
        lastRender = performance.now();
      }
      if ($('library-style').value === String(index) && cached.profile) renderDifficultyBreakdown(cached.profile, entry.name);
    }
  };
  $('difficulty-status').textContent = entries.length ? 'Reading styles locally to calculate difficulty…' : 'Import a style or folder to see difficulty ratings.';
  await Promise.all([work(), work()]);
  if (request === difficultyRequest) {
    refreshStyleBrowser();
    updateTransport();
  }
}

const styleFilters = {
  folders: new Set(), tempos: new Set(), meters: new Set(), difficulties: new Set(),
};
let recentStyles = [];
try { recentStyles = readRecentStyles(); }
catch (error) { reportError(new Error(`Could not restore recent styles: ${error.message}`)); }
let recentOnly = false;

function renderFilterButtons(id, options, selected) {
  const container = $(id);
  const focused = container.contains(document.activeElement) ? document.activeElement.dataset.value : null;
  container.replaceChildren(...options.map(({ value, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'small-button filter-button';
    button.dataset.value = value;
    button.textContent = label;
    button.setAttribute('aria-pressed', String(selected.has(value)));
    button.addEventListener('click', () => {
      if (selected.has(value)) selected.delete(value);
      else selected.add(value);
      refreshStyleBrowser();
    });
    return button;
  }));
  if (focused) [...container.children].find(button => button.dataset.value === focused)?.focus();
}

function refreshStyleBrowser() {
  const rows = styleEntries.map((entry, index) => ({ entry, index, ...entryDifficulties.get(entry) }));
  const folders = [...new Set(rows.map(row => row.entry.category))].sort();
  const meters = [...new Set(rows.flatMap(row => row.profile?.meters || []))].sort();
  for (const folder of styleFilters.folders) if (!folders.includes(folder)) styleFilters.folders.delete(folder);
  renderFilterButtons('style-folder-filters', folders.map(value => ({ value, label: value })), styleFilters.folders);
  renderFilterButtons('style-tempo-filters', TEMPO_BANDS.map(band => ({
    value: band.id, label: `${band.label} · ${band.min === 0 ? '<60' : band.max === Infinity ? `${band.min}+` : `${band.min}-${band.max}`} BPM`,
  })), styleFilters.tempos);
  renderFilterButtons('style-meter-filters', meters.map(value => ({ value, label: value })), styleFilters.meters);
  renderFilterButtons('style-level-filters', [
    { value: '0', label: 'Easy' }, { value: '1', label: 'Medium' }, { value: '2', label: 'Hard' },
    { value: 'pending', label: 'Unrated / unavailable' },
  ], styleFilters.difficulties);
  const excluded = rows.filter(row => row.error);
  $('style-excluded').hidden = excluded.length === 0;
  $('style-excluded-list').replaceChildren(...excluded.map(row => {
    const item = document.createElement('li');
    item.textContent = `${row.entry.category} / ${row.entry.name}: ${row.error.message}`;
    return item;
  }));
  const available = rows.filter(row => !row.error);
  const visible = filterStyleRows(available, {
    ...styleFilters, search: $('style-search').value, sort: $('style-sort').value,
    recentOnly, recent: recentStyles,
  });
  $('style-result-count').textContent = `${visible.length} of ${available.length} styles${excluded.length ? ` · ${excluded.length} broken sources excluded` : ''}`;
  const results = $('style-results');
  const focused = results.contains(document.activeElement) ? document.activeElement.dataset.index : null;
  results.replaceChildren(...visible.map(row => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'style-result';
    button.dataset.index = String(row.index);
    button.setAttribute('aria-pressed', String($('library-style').value === String(row.index)));
    button.dataset.ready = String(Boolean(row.profile));
    button.disabled = busy || transport.mode !== 'stop' || !row.profile;
    const title = document.createElement('strong');
    title.textContent = row.entry.name;
    const meta = document.createElement('span');
    meta.textContent = `${row.entry.category} · ${row.profile ? difficultyLabel(row.profile) : 'Rating pending'} · ${row.profile?.bpms?.join(' / ') || '—'} BPM · ${row.profile?.meters?.join(' / ') || '—'}`;
    button.append(title, meta);
    button.addEventListener('click', () => {
      $('library-style').value = String(row.index);
      $('library-style').dispatchEvent(new Event('change'));
      refreshStyleBrowser();
    });
    return button;
  }));
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No styles match these filters. Clear filters or import another folder.';
    results.append(empty);
  }
  if (focused) [...results.children].find(button => button.dataset.index === focused)?.focus();
}

$('style-search').addEventListener('input', refreshStyleBrowser);
$('style-sort').addEventListener('change', refreshStyleBrowser);
$('style-reset-filters').addEventListener('click', () => {
  Object.values(styleFilters).forEach(selected => selected.clear());
  $('style-search').value = '';
  recentOnly = false;
  $('style-recent').setAttribute('aria-pressed', 'false');
  refreshStyleBrowser();
});
$('style-recent').addEventListener('click', () => {
  recentOnly = !recentOnly;
  $('style-recent').setAttribute('aria-pressed', String(recentOnly));
  refreshStyleBrowser();
});

async function useStyleFolder(handle, remember) {
  const entries = await scanStyleFolder(handle);
  if (!entries.length) throw new Error('No supported styles found in this folder. Choose a folder containing .sty, .prs, .sst, .mid or .midi files.');
  folderEntries = entries;
  renderStyleLibrary();
  rememberedFolder = handle;
  $('restore-style-folder').hidden = false;
  $('forget-style-folder').hidden = false;
  let warning = '';
  if (remember) {
    try { await saveStyleFolder(handle); }
    catch (error) {
      console.warn(error);
      warning = ` Folder is usable now, but could not be remembered: ${error.message}. Select it again next visit.`;
    }
  }
  $('folder-status').textContent = `${handle.name} · ${entries.length} styles, grouped by subfolder.${warning || ' Folder access is remembered locally; browser permission may be needed next visit.'}`;
  notify(warning || `Folder ready: ${entries.length} styles. Select one to preview, then Load style to practice.`, Boolean(warning));
}

async function restoreFolderOnVisit() {
  const request = folderRequest;
  if (!window.showDirectoryPicker) {
    $('folder-status').textContent = 'Open style folder imports a collection for this session. Remembered folder access requires desktop Chrome or Edge.';
    return;
  }
  try {
    const handle = await readStyleFolder();
    if (request !== folderRequest) return;
    if (!handle) return;
    rememberedFolder = handle;
    $('restore-style-folder').hidden = false;
    $('forget-style-folder').hidden = false;
    $('folder-status').textContent = `Remembered folder: ${handle.name}. Click Open remembered folder to restore access.`;
    // Automatic restore must not prompt for permission or interrupt a user selection.
    if (await folderPermission(handle) && request === folderRequest) {
      const entries = await scanStyleFolder(handle);
      if (request !== folderRequest) return;
      folderEntries = entries;
      renderStyleLibrary();
      $('folder-status').textContent = `${handle.name} · ${entries.length} styles restored. Select a style to preview.`;
    }
  } catch (error) {
    if (request !== folderRequest) return;
    console.warn(error);
    $('folder-status').textContent = `Could not restore the style folder: ${error.message}. Use Open style folder to select it again.`;
  }
}

$('open-style-folder').addEventListener('click', async () => {
  if (busy || transport.mode !== 'stop') return;
  folderRequest++;
  stopAudition();
  if (!window.showDirectoryPicker) { $('style-folder-files').click(); return; }
  busy = true;
  updateTransport();
  try {
    const handle = await window.showDirectoryPicker({ id: 'style-library', mode: 'read' });
    await libraryReady;
    await useStyleFolder(handle, true);
  } catch (error) {
    if (error.name === 'AbortError') notify('Folder selection cancelled. Your library is unchanged.');
    else {
      $('folder-status').textContent = `Folder could not be opened: ${error.message}. Select it again or check folder permissions.`;
      reportError(error);
    }
  } finally { busy = false; updateTransport(); }
});
$('restore-style-folder').addEventListener('click', async () => {
  if (busy || transport.mode !== 'stop' || !rememberedFolder) return;
  folderRequest++;
  stopAudition();
  busy = true;
  updateTransport();
  try {
    if (!await folderPermission(rememberedFolder, true)) throw new Error('Read access was not granted. Retry Open remembered folder or select another folder.');
    await useStyleFolder(rememberedFolder, false);
  } catch (error) {
    $('folder-status').textContent = `Remembered folder is unavailable: ${error.message}`;
    reportError(error);
  } finally { busy = false; updateTransport(); }
});
$('forget-style-folder').addEventListener('click', async () => {
  if (busy || transport.mode !== 'stop') return;
  folderRequest++;
  stopAudition();
  busy = true;
  updateTransport();
  try {
    await forgetStyleFolder();
    rememberedFolder = null;
    folderEntries = [];
    renderStyleLibrary();
    $('restore-style-folder').hidden = true;
    $('forget-style-folder').hidden = true;
    $('folder-status').textContent = 'Folder forgotten. No files were deleted; your loaded exercise is unchanged.';
    notify('Remembered folder removed from this browser.');
  } catch (error) { reportError(error); }
  finally { busy = false; updateTransport(); }
});
$('style-folder-files').addEventListener('change', async event => {
  if (!event.target.files.length) return;
  stopAudition();
  folderRequest++;
  await libraryReady;
  const entries = stylesFromFiles(event.target.files);
  event.target.value = '';
  if (!entries.length) { notify('No supported styles found. Choose a folder containing .sty, .prs, .sst, .mid or .midi files.', true); return; }
  folderEntries = entries;
  renderStyleLibrary();
  $('folder-status').textContent = `${entries.length} styles available for this session only. This browser cannot remember folder access; select the folder again next visit.`;
  notify('Folder imported locally. Select a style to preview, then Load style to practice.');
});

async function loadLibrary() {
  try {
    const response = await fetch(assetUrl('library.json'));
    if (!response.ok) throw new Error(`Local library unavailable (HTTP ${response.status}). Run scripts\\copy-library.ps1 to populate it.`);
    const catalog = await response.json();
    if (!Array.isArray(catalog.styles) || !Array.isArray(catalog.soundfonts)) throw new Error('Invalid local library manifest.');
    if (catalog.edition === 'public' && (!catalog.soundfonts[0]?.version ||
        !/^[a-f0-9]{64}$/i.test(catalog.soundfonts[0]?.sha256) || !catalog.soundfonts[0]?.name)) {
      throw new Error('Invalid starter SoundFont catalog.');
    }
    catalog.soundfonts.forEach(font => assetUrl(font.url));
    catalog.styles = catalog.styles.map(entry => ({ ...entry, url: assetUrl(entry.url) }));
    library = catalog;
    renderStyleLibrary();
    if (library.soundfonts.length) localFontUrl = library.soundfonts[0].url;
    const publicEdition = library.edition === 'public';
    $('library-status').textContent = publicEdition ? 'Built-in demo ready. Import your own .sty or MIDI file; no private Yamaha styles are distributed.' : `${library.styles.length} local styles · grouped by category`;
    $('starter-setup').hidden = !publicEdition;
    if (publicEdition) {
      soundfontName = 'GeneralUser GS (not loaded)';
      $('audio-status').textContent = soundfontName;
      $('audio-detail').textContent = 'Load starter sounds (~31 MiB), your own .sf2, or choose Preview synth.';
      $('load-local-font').textContent = 'Load starter sounds';
      $('sound-license').href = assetUrl('licenses/GeneralUser-GS-LICENSE.txt');
      $('help-dialog').querySelectorAll('p').forEach(paragraph => {
        if (paragraph.textContent.includes('supplied JJazzLab')) paragraph.textContent = 'Starter audio uses GeneralUser GS (~31 MiB). Load it once and save it in this browser, or select your own licensed SF2. Preview synth is an explicit lightweight alternative, not GM-quality. Imported files stay on your device.';
      });
      try {
        const saved = await readSavedSounds(library.soundfonts[0]);
        savedStarterAvailable = Boolean(saved);
        $('cache-status').textContent = saved ? 'Starter sounds are saved in this browser; they will be validated when loaded.' : 'Starter sounds have not been saved in this browser.';
      } catch (error) {
        console.warn(error);
        $('cache-status').textContent = `Browser storage unavailable: ${error.message}. Starter sounds can still play for this session.`;
      }
    }
    updateTransport();
  } catch (error) {
    libraryFailure = error;
    $('library-status').textContent = 'Local library unavailable';
    reportError(error);
  }
}
async function start(mode) {
  if (busy) return;
  stopAudition();
  if (!exercise.target.length) { notify('No target notes in this track at the current density. Select another track or section.', true); return; }
  const request = ++startRequest;
  try {
    transport.stop();
    busy = true;
    updateTransport();
    for (const id of ['play', 'step', 'record']) $(id).disabled = true;
    await libraryReady;
    if (libraryFailure && audio.soundfont === null && !$('preview').checked) throw libraryFailure;
    if (request !== startRequest) return;
    if (library.edition === 'public' && audio.soundfont === null && !$('preview').checked && !savedStarterAvailable) {
      busy = false;
      updateTransport();
      showSoundSetup(mode);
      return;
    }
    await ensureAudio();
    if (mode === 'record') await withReadiness('audio', () => audio.loadEncouragement());
    if (request !== startRequest) return;
    busy = false;
    const bpm = Number($('bpm').value);
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 240) throw new Error('Tempo must be between 30 and 240 BPM.');
    // Keep unlocked layers, but start a new set of qualifying loops for this recording.
    completedQualifyingScores = null;
    progression.streak = 0;
    $('loop-count').textContent = 'Loop 1';
    updateProgress();
    exercise = makeExercise();
    notation.render(exercise, notationKey());
    updateDensity();
    transport.start(mode, exercise, exercise.playbackBpm);
    updateLatency();
    const message = mode === 'record' ? 'One-bar count-in, then your turn. Target part muted; play to the steady clock.' :
      mode === 'step' ? 'Play the highlighted pitches. Hold melodic notes together to complete a shape.' : 'Listen closely. The score and controller follow your target notes.';
    notify(`${message}${starterWarning ? ` ${starterWarning}` : ''}`, Boolean(starterWarning));
  } catch (error) { if (error.name === 'AbortError') notify('Sound loading cancelled.'); else reportError(error); }
  finally {
    busy = false;
    for (const id of ['play', 'step', 'record']) $(id).disabled = false;
    updateTransport();
  }
}

for (const mode of ['play', 'step', 'record']) $(mode).addEventListener('click', () => void start(mode));
$('stop').addEventListener('click', () => {
  stopAudition();
  startRequest++;
  pendingMode = null;
  soundLoad?.abort();
  stopPractice();
  completedQualifyingScores = null;
  progression.streak = 0;
  updateProgress();
  notify('Stopped. Loop position reset — ready for another round.');
});
$('loop').addEventListener('click', () => {
  transport.setLoop(!transport.loop);
  $('loop').setAttribute('aria-pressed', String(transport.loop));
  $('loop').querySelector('span').textContent = `LOOP: ${transport.loop ? 'ON' : 'OFF'}`;
});
$('solo').addEventListener('change', () => {
  transport.solo = $('solo').checked;
  updateTransport();
  notify(transport.solo ? 'Solo enabled: hear only the target notes in Play/Step. Record keeps the target muted with count-in and metronome.' :
    'Solo disabled: other style tracks return as backing.');
});
$('click').addEventListener('change', () => {
  transport.clickEnabled = $('click').checked;
  notify(transport.clickEnabled ? 'Steady click enabled in all modes; Step pauses it while waiting.' : 'Steady click off. Record still has its one-bar count-in.');
});
$('click-sound').addEventListener('change', () => { audio.clickSound = $('click-sound').value; });
const SFX_KEY = 'style-trainer-sfx-type';
try {
  const saved = localStorage.getItem(SFX_KEY);
  if (saved !== null) {
    audio.setSfxType(saved);
    $('sfx-type').value = saved;
  }
} catch (error) {
  reportError(new Error(`Could not restore the sound-effects preference: ${error.message}`));
}
$('sfx-type').addEventListener('change', () => {
  try {
    audio.setSfxType($('sfx-type').value);
  } catch (error) { reportError(error); return; }
  try {
    localStorage.setItem(SFX_KEY, audio.sfxType);
    notify(`Sound effects: ${SFX_TYPES[audio.sfxType]}. Preference saved.`);
  } catch (error) {
    reportError(new Error(`Sound effects changed for this session, but could not be remembered: ${error.message}`));
  }
});
const LATENCY_KEY = 'style-trainer-latency-adjust-ms';
function readLatencyAdjust() {
  try {
    const value = Number(localStorage.getItem(LATENCY_KEY) ?? 0);
    return Number.isFinite(value) ? Math.max(-300, Math.min(800, value)) : 0;
  } catch { return 0; }
}
function updateLatency() {
  const detected = audio.outputLatencyMs();
  const adjust = Number($('latency-adjust').value) || 0;
  const latency = Math.max(0, Math.min(1000, detected + adjust));
  const text = audio.context ? `Detected audio delay ${Math.round(detected)} ms · compensating ${Math.round(latency)} ms` :
    'Detected audio delay appears after sound starts.';
  transport.latencyMs = latency;
  if ($('latency-detail').textContent !== text) $('latency-detail').textContent = text;
}
function setLatencyAdjust(value) {
  const adjust = Math.round(Math.max(-300, Math.min(800, value)));
  $('latency-adjust').value = String(adjust);
  try { localStorage.setItem(LATENCY_KEY, String(adjust)); } catch { /* Storage may be blocked; the setting still applies now. */ }
  updateLatency();
}
$('latency-adjust').value = String(readLatencyAdjust());
$('latency-adjust').addEventListener('change', () => {
  const value = Number($('latency-adjust').value);
  setLatencyAdjust(Number.isFinite(value) ? value : 0);
  $('latency-status').textContent = `Extra delay set to ${$('latency-adjust').value} ms.`;
});
$('calibrate-latency').addEventListener('click', () => {
  const offset = medianTimingOffset(history.at(-1)?.inputs ?? []);
  if (offset === null) {
    $('latency-status').textContent = 'Need at least 4 correct-pitch presses in the last recorded loop to calibrate.';
    return;
  }
  setLatencyAdjust(Number($('latency-adjust').value) + offset);
  $('calibrate-latency').disabled = true;
  $('latency-status').textContent = `Last loop averaged ${Math.round(Math.abs(offset))} ms ${offset < 0 ? 'early' : 'late'}. Extra delay is now ${$('latency-adjust').value} ms; record again to check.`;
});
function changeHarmony(next) {
  const previous = randomizedHarmony;
  randomizedHarmony = next;
  try {
    makeExercise();
  } catch (error) {
    randomizedHarmony = previous;
    throw error;
  }
  progression.selectLevel(progression.level);
  completedQualifyingScores = null;
  history = [];
  rebuild();
  updateTransport();
}
$('randomize-chords').addEventListener('click', () => {
  if (busy || transport.mode !== 'stop') return;
  try {
    const key = $('harmony-key').value;
    changeHarmony(randomHarmony(key, Number($('bars').value)));
    notify(`New ${key} progression: ${randomizedHarmony.map(chord => chord.name).join(' → ')}. One chord per bar; all pitched parts move together. Full-pattern, normal-speed scores count toward level-up.`);
  } catch (error) { reportError(error); }
});
$('restore-chords').addEventListener('click', () => {
  if (busy || transport.mode !== 'stop') return;
  try { changeHarmony(null); notify('Original style harmony restored. Qualifying-loop count reset.'); }
  catch (error) { reportError(error); }
});
$('harmony-key').addEventListener('change', () => {
  try {
    changeHarmony(null);
    notify('Progression key selected. Press Randomize chords to generate a progression in this key.');
  } catch (error) { reportError(error); }
});
for (const id of ['focus', 'bars', 'section', 'bpm']) $(id).addEventListener('change', () => {
  try {
    if (!$('bpm').checkValidity()) throw new Error('Tempo must be between 30 and 240 BPM.');
    if (id === 'bars') randomizedHarmony = null;
    if (id === 'section') {
      randomizedHarmony = randomHarmony($('harmony-key').value, Number($('bars').value));
      const start = style.sections[Number($('section').value)].start;
      $('bpm').value = Math.round(style.tempos.filter(t => t.tick <= start).at(-1)?.bpm ?? 120);
      updateTracks();
    }
    if (id === 'bars') updatePracticeBars();
    if (id === 'bpm') { progression.streak = 0; completedQualifyingScores = null; history = []; }
    else resetProgress();
    rebuild();
    updateProgress();
  } catch (error) { reportError(error); }
});
for (const id of ['practice-bar', 'practice-speed']) $(id).addEventListener('change', () => {
  try {
    progression.streak = 0;
    completedQualifyingScores = null;
    history = [];
    rebuild();
    updateProgress();
    notify(exercise.memoryActive ? `Play by memory: each ${QUALIFYING_SCORE}%+ loop hides one bar; below ${QUALIFYING_SCORE}% restores one.` :
      exercise.nextSpeed != null ? `Speed ladder selected: three Record loops at ${QUALIFYING_SCORE}% or higher advance from ${exercise.practiceSpeed}% to ${exercise.nextSpeed}%. They do not need to be consecutive.` :
      exercise.practiceOnly ? 'Practice drill selected. Scores are feedback only; return to the full pattern at normal tempo for level-up.' : `Full pattern restored. Record three loops at ${QUALIFYING_SCORE}% or higher to advance; they do not need to be consecutive.`);
  } catch (error) { reportError(error); }
});
$('demo').addEventListener('click', () => {
  setStyle(createDemo());
  notify('Demo restored. Welcome back to Midnight Pocket.');
  void auditionStyle(style);
});
$('library-style').addEventListener('change', async () => {
  stopAudition();
  updateTransport();
  $('library-difficulty').replaceChildren();
  if (!$('library-style').value) return;
  const request = auditionRequest;
  const entry = styleEntries[Number($('library-style').value)];
  try {
    const cached = entryDifficulties.get(entry);
    if (cached?.profile) renderDifficultyBreakdown(cached.profile, entry.name);
    const next = await readParsedStyle(entry);
    if (request === auditionRequest) {
      renderDifficultyBreakdown(entryDifficulties.get(entry).profile, entry.name);
      await auditionStyle(next, request);
    }
  } catch (error) {
    if (request === auditionRequest) {
      $('library-difficulty').textContent = `Difficulty unavailable for ${entry.name}: ${error.message}`;
      reportError(error);
    }
  }
});
async function loadLibraryStyle(entry) {
  if (!entry || busy || transport.mode !== 'stop') return;
  stopAudition();
  busy = true;
  updateTransport();
  try {
    const next = await readParsedStyle(entry);
    buildExercise(next);
    setStyle(next, { source: entry });
    if ($('mastery-dialog').open) $('mastery-dialog').close();
    notify(`Loaded ${entry.category} / ${entry.name}. ${next.sourceType === 'style' ? 'A random C-major chord progression was selected.' : 'Using chords from the MIDI arrangement.'} Select a practice track and section.`);
  } catch (error) { reportError(error); }
  finally { busy = false; updateTransport(); }
}
$('load-style').addEventListener('click', () => {
  if ($('library-style').value) void loadLibraryStyle(styleEntries[Number($('library-style').value)]);
});
$('load-local-font').addEventListener('click', async () => {
  if (busy || transport.mode !== 'stop') return;
  busy = true;
  updateTransport();
  let loaded = false;
  try {
    const warning = await loadLocalFont();
    notify(warning || 'SoundFont loaded. Your band is ready.', Boolean(warning));
    loaded = true;
  } catch (error) {
    if (error.name === 'AbortError') notify('Sound loading cancelled.');
    else reportError(error);
  } finally {
    busy = false;
    updateTransport();
    if (loaded) resumePendingMode();
  }
});
$('cancel-sounds').addEventListener('click', () => {
  pendingMode = null;
  startRequest++;
  soundLoad?.abort();
});
$('clear-sounds').addEventListener('click', async () => {
  busy = true;
  updateTransport();
  try {
    await clearSavedSounds();
    savedStarterAvailable = false;
    $('cache-status').textContent = 'Saved starter sounds removed. Already loaded sounds remain usable until this tab closes.';
    notify('Saved starter sounds removed from this browser.');
  } catch (error) { reportError(error); }
  finally { busy = false; updateTransport(); }
});
$('style-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  stopAudition();
  try {
    if (file.size > 32 * 1024 * 1024) throw new Error('Choose a MIDI/style file smaller than 32 MiB.');
    const next = parseMidi(await file.arrayBuffer(), file.name);
    // Validate before replacing the currently working exercise.
    buildExercise(next);
    setStyle(next);
    notify(`Loaded ${file.name}. ${next.sourceType === 'style' ? 'A random C-major chord progression was selected' : 'Using chords inferred from the MIDI arrangement'}${next.casm.length ? '; Yamaha source-chord transposition policies loaded' : ''}; fixed practice tempo.`);
    void auditionStyle(next);
  } catch (error) { reportError(error); }
  finally { event.target.value = ''; }
});
$('sf-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  busy = true;
  let loaded = false;
  updateTransport();
  try {
    await withReadiness('audio', async () => {
      notify(`Loading ${file.name} locally…`);
      const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (String.fromCharCode(...header.slice(0, 4)) !== 'RIFF' || String.fromCharCode(...header.slice(8, 12)) !== 'sfbk') throw new Error('Choose a valid .sf2 SoundFont file.');
      await audio.loadSoundfont(await file.arrayBuffer());
    });
    soundfontName = file.name;
    starterWarning = '';
    $('preview').checked = false;
    audio.preview = false;
    $('audio-status').textContent = soundfontName;
    $('audio-detail').textContent = 'FluidSynth / WebAssembly · General MIDI';
    notify('SoundFont loaded. Your band is ready.');
    loaded = true;
  } catch (error) { reportError(error); }
  finally { busy = false; event.target.value = ''; updateTransport(); if (loaded) resumePendingMode(); }
});
$('preview').addEventListener('change', () => {
  audio.preview = $('preview').checked;
  readiness.audio.error = null;
  $('audio-status').textContent = $('preview').checked ? 'Preview synth (not GM)' : soundfontName;
  $('audio-detail').textContent = $('preview').checked ? 'Lightweight oscillator audio · load SF2 for authentic playback' :
    audio.soundfont !== null ? 'FluidSynth / WebAssembly · General MIDI' : library.edition === 'public' ? 'Load starter sounds or your own .sf2.' : 'Local GM sound · loads on first playback';
  if (audio.preview) resumePendingMode();
});
$('volume').addEventListener('input', e => audio.setVolume(Number(e.target.value) / 100));
async function prepareMidiSounds() {
  await resumeAudio();
  await libraryReady;
  if (!controller.input) { notify('MIDI access granted. Connect a device, or use the on-screen keys.'); return; }
  if (audio.soundfont === null && !audio.preview) {
    if (library.edition === 'public') { busy = false; updateTransport(); showSoundSetup(null); return; }
    busy = true;
    updateTransport();
    await ensureAudio();
  }
  notify('MIDI connected. Play any note, even while stopped. Check your LED output port and note layout.');
}
$('connect-midi').addEventListener('click', async () => {
  busy = true;
  updateTransport();
  try {
    await resumeAudio();
    await withReadiness('midi', () => controller.connect());
    await prepareMidiSounds();
  }
  catch (error) { reportError(error); }
  finally { busy = false; updateTransport(); }
});
$('midi-input').addEventListener('change', async e => {
  busy = true;
  updateTransport();
  controller.setInput(e.target.value);
  try { await prepareMidiSounds(); }
  catch (error) { reportError(error); }
  finally { busy = false; updateTransport(); }
});
$('midi-output').addEventListener('change', e => controller.setOutput(e.target.value));
$('test-led').addEventListener('click', async () => {
  $('test-led').disabled = true;
  try {
    await controller.testLight();
    notify('Sent channel-1 LED on/off to your last pad note. If it stayed dark, check LPX MIDI output and use Lighting Custom mode 3/4 or Programmer mode.');
  } catch (error) { reportError(error); }
  finally { updateTransport(); }
});
$('help').addEventListener('click', () => {
  releaseInputs();
  $('help-dialog').showModal();
});
$('close-help').addEventListener('click', () => $('help-dialog').close());
$('help-dialog').addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); $('help-dialog').close(); }
});
$('help-dialog').addEventListener('close', () => $('help').focus());

function selectMasteryTab(tab, focus = false) {
  const tabs = [...document.querySelectorAll('#mastery-dialog [role="tab"]')];
  for (const candidate of tabs) {
    const selected = candidate === tab;
    candidate.setAttribute('aria-selected', String(selected));
    candidate.tabIndex = selected ? 0 : -1;
    $(candidate.getAttribute('aria-controls')).hidden = !selected;
  }
  if (focus) tab.focus();
}

for (const tab of document.querySelectorAll('#mastery-dialog [role="tab"]')) {
  tab.addEventListener('click', () => selectMasteryTab(tab));
  tab.addEventListener('keydown', event => {
    const tabs = [...document.querySelectorAll('#mastery-dialog [role="tab"]')];
    const current = tabs.indexOf(tab);
    const target = event.key === 'Home' ? 0 :
      event.key === 'End' ? tabs.length - 1 :
        event.key === 'ArrowRight' ? (current + 1) % tabs.length :
          event.key === 'ArrowLeft' ? (current - 1 + tabs.length) % tabs.length : -1;
    if (target < 0) return;
    event.preventDefault();
    selectMasteryTab(tabs[target], true);
  });
}

for (const [triggerId, dialogId] of [['open-style', 'style-dialog'], ['open-devices', 'devices-dialog'], ['open-mastery', 'mastery-dialog']]) {
  const trigger = $(triggerId);
  const dialog = $(dialogId);
  trigger.setAttribute('aria-controls', dialogId);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', () => {
    if (dialog.open) { dialog.close(); return; }
    for (const other of document.querySelectorAll('.setup-drawer[open]')) other.close();
    if ($('harmony-popover').matches(':popover-open')) $('harmony-popover').hidePopover();
    if (dialogId === 'devices-dialog') updateLatency();
    if (dialogId === 'mastery-dialog') {
      renderMasteryDialog();
      selectMasteryTab($('mastery-tab-styles'));
    }
    releaseInputs();
    dialog.show();
    if (dialogId === 'style-dialog') {
      refreshStyleBrowser();
      if (!$('library-style').value) renderDifficultyBreakdown(currentDifficulty, style.name);
      void rateStyleLibrary();
    }
    trigger.setAttribute('aria-expanded', 'true');
    dialog.querySelector('[data-close]').focus();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (dialogId === 'style-dialog') { difficultyRequest++; stopAudition(); }
    if (dialogId === 'devices-dialog') pendingMode = null;
    trigger.setAttribute('aria-expanded', 'false');
    if (!document.querySelector('.setup-drawer[open]') && !$('harmony-popover').matches(':popover-open')) trigger.focus();
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => $(button.dataset.close).close());
}
$('harmony-popover').addEventListener('beforetoggle', event => {
  if (event.newState === 'open') {
    for (const dialog of document.querySelectorAll('.setup-drawer[open]')) dialog.close();
    releaseInputs();
  }
});
$('harmony-popover').addEventListener('toggle', event => {
  $('open-harmony').setAttribute('aria-expanded', String(event.newState === 'open'));
});
$('show-keys').addEventListener('change', () => {
  releaseInputs();
  $('keys-panel').hidden = !$('show-keys').checked;
});
function updateReadiness() {
  const midiWaiting = !controller.navigator?.requestMIDIAccess ? 'Web MIDI unavailable — use Chrome or Edge' :
    !controller.preferences ? 'MIDI not set up — use Connect MIDI' :
      !controller.navigator.permissions?.query ? 'Automatic MIDI permission check unavailable — use Connect MIDI' :
    controller.permission?.state === 'denied' ? 'MIDI blocked — allow MIDI in your browser site settings' :
      controller.permission?.state === 'prompt' ? 'MIDI permission needed — use Connect MIDI' :
        controller.preferences.input ? 'Waiting for remembered MIDI input — reconnect your device' : 'No MIDI input selected';
  const midi = readiness.midi.pending ? 'Connecting MIDI…' : readiness.midi.error ? `MIDI connection failed: ${readiness.midi.error.message}` :
    controller.input ? 'MIDI connected' : midiWaiting;
  const sound = readiness.audio.pending ? 'Loading audio…' : readiness.audio.error ? `Audio failed: ${readiness.audio.error.message}` :
    audio.preview ? 'Preview audio' : audio.soundfont !== null ? 'SF2 ready' : 'Audio not loaded — play a note or start playback';
  for (const [id, ready, description, state] of [
    ['audio-connection', audio.preview || audio.soundfont !== null, sound, readiness.audio],
    ['midi-connection', Boolean(controller.input), midi, readiness.midi],
  ]) {
    $(id).classList.toggle('loading', state.pending > 0);
    $(id).classList.toggle('failed', !state.pending && Boolean(state.error));
    $(id).classList.toggle('idle', !state.pending && !state.error && !ready);
    $(id).setAttribute('aria-busy', String(state.pending > 0));
    $(id).setAttribute('aria-label', description);
    $(id).title = description;
  }
  $('open-devices').setAttribute('aria-label', `Devices & Audio: ${midi}, ${sound}`);
}
new MutationObserver(updateReadiness).observe($('audio-status'), { childList: true, subtree: true });
new MutationObserver(updateReadiness).observe($('input-status'), { childList: true, subtree: true });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const drawer = document.querySelector('.setup-drawer[open]');
    if (drawer) { e.preventDefault(); drawer.close(); }
    else if ($('harmony-popover').matches(':popover-open')) {
      e.preventDefault();
      $('harmony-popover').hidePopover();
      $('open-harmony').focus();
    }
    return;
  }
  if ($('keys-panel').hidden || e.target.closest('input, select, textarea, dialog, button, a, summary, [popover]') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const i = shortcuts.indexOf(e.key.toLowerCase());
  const pitch = currentGroup()?.pitches[i];
  if (i < 0 || pitch === undefined) return;
  e.preventDefault();
  pressedKeys.set(e.code, pitch);
  void playInput(pitch, true);
});
document.addEventListener('keyup', e => {
  const pitch = pressedKeys.get(e.code);
  if (pitch === undefined) return;
  pressedKeys.delete(e.code);
  handleInput(pitch, false);
});
const releaseInputs = () => {
  for (const pitch of new Set([...pressedKeys.values(), ...pointerNotes.values()])) handleInput(pitch, false);
  pressedKeys.clear();
  pointerNotes.clear();
};
window.addEventListener('blur', releaseInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && transport.mode !== 'stop') {
    releaseInputs();
    stopPractice();
    notify('Playback stopped while the tab was hidden to keep training timing reliable.');
  }
});
window.addEventListener('pagehide', () => stopPractice());
let resizeTimer;
let notationWidth = $('notation').clientWidth;
new ResizeObserver(() => {
  const width = $('notation').clientWidth;
  if (width === notationWidth) return;
  notationWidth = width;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    try { if (exercise) notation.render(exercise, notationKey()); }
    catch (error) { reportError(error); }
  }, 100);
}).observe($('notation'));
function animate() {
  if (exercise) {
    if (transport.mode !== 'stop') updateLatency();
    const tick = transport.heardPosition();
    const bar = Math.min(exercise.bars, Math.floor(tick / exercise.barTicks) + 1);
    $('measure').textContent = exercise.sourceBar ? `PATTERN BAR ${String(exercise.sourceBar).padStart(2, '0')} · DRILL` :
      `BAR ${String(bar).padStart(2, '0')} / ${String(exercise.bars).padStart(2, '0')}`;
    $('timeline-fill').style.width = `${100 * tick / exercise.durationTicks}%`;
    notation.update(tick, exercise.barTicks);
    const beat = Math.floor(tick / (exercise.ppq * 4 / exercise.meter.denominator)) % exercise.meter.numerator;
    [...$('beat-dots').children].forEach((dot, i) => dot.classList.toggle('active', beat === i && transport.mode !== 'stop'));
    if (transport.mode === 'record' && performance.now() - transport.latencyMs < transport.origin) {
      const remaining = Math.ceil((transport.origin - performance.now() + transport.latencyMs) / transport.beatMs);
      $('mode-description').textContent = `Count-in · ${remaining}`;
      const countBeat = (exercise.meter.numerator - remaining) % exercise.meter.numerator;
      [...$('beat-dots').children].forEach((dot, i) => dot.classList.toggle('active', countBeat === i));
    } else if (transport.mode === 'record') $('mode-description').textContent = 'Target muted · ±1/32 perfect, ±1/16 half score';
    updatePads();
    updatePiano();
  }
  requestAnimationFrame(animate);
}

function updateMasteryBadge() {
  const trophyKeys = Object.keys(mastery.trophies || {});
  const unlockedCount = trophyKeys.length;
  $('open-mastery').title = `${unlockedCount} / ${TROPHIES.length} Trophies Unlocked`;
}

function masteryPill(text, variant = '') {
  const pill = document.createElement('span');
  pill.className = `mastery-pill ${variant}`.trim();
  pill.textContent = text;
  return pill;
}

function renderMasteryTrack(track) {
  const row = document.createElement('div');
  row.className = `mastery-track ${track.mastered ? 'mastered' : ''}`;
  const identity = document.createElement('div');
  identity.className = 'mastery-track-info';
  const title = document.createElement('strong');
  title.textContent = track.name;
  const meta = document.createElement('span');
  meta.textContent = `${track.styleParts.map(part => STYLE_PARTS[part]).join(' / ')}${track.bestScore ? ` · Best ${track.bestScore}%${track.bestBpm ? ` @ ${track.bestBpm} BPM` : ''}` : ''}`;
  identity.append(title, meta);
  const status = track.mastered ? masteryPill('✓ Mastered', 'complete') :
    masteryPill(track.highestLevel ? `Level ${track.highestLevel} / ${track.maxLevel}` : 'Not started');
  row.append(identity, status);
  return row;
}

function renderMasterySection(section) {
  const details = document.createElement('details');
  details.className = `mastery-section-item ${section.mastered ? 'mastered' : ''}`;
  const summary = document.createElement('summary');
  const title = document.createElement('strong');
  title.textContent = section.name;
  summary.append(title, section.mastered
    ? masteryPill('✓ Section mastered', 'complete')
    : masteryPill(`${section.completed} / ${section.total} instruments`));
  const tracks = document.createElement('div');
  tracks.className = 'mastery-track-list';
  tracks.replaceChildren(...section.tracks.map(renderMasteryTrack));
  details.append(summary, tracks);
  return details;
}

function familyPill(label, summary) {
  if (!summary.applicable) return masteryPill(`${label} · N/A`, 'muted');
  return summary.mastered
    ? masteryPill(`✓ All ${label} mastered`, 'complete')
    : masteryPill(`${label} · ${summary.completed} / ${summary.total}`);
}

function renderMasteryStyle(model) {
  const details = document.createElement('details');
  details.className = `mastery-style-item ${model.hero ? 'hero' : ''}`;
  details.open = model.name === style.name;
  const summary = document.createElement('summary');
  const identity = document.createElement('div');
  identity.className = 'style-item-info';
  const title = document.createElement('span');
  title.className = 'style-item-title';
  title.textContent = model.name;
  if (model.name === style.name) title.append(masteryPill('Current', 'current'));
  const meta = document.createElement('span');
  meta.className = 'style-item-meta';
  meta.textContent = `${model.category}${model.bestScore ? ` · Best ${model.bestScore}%${model.bestBpm ? ` @ ${model.bestBpm} BPM` : ''}` : ''}`;
  identity.append(title, meta);
  const status = model.hero
    ? masteryPill('🏆 Style Hero', 'hero')
    : masteryPill(`${model.completedTracks} / ${model.totalTracks} parts`);
  summary.append(identity, status);

  const body = document.createElement('div');
  body.className = 'mastery-style-body';
  const actions = document.createElement('div');
  actions.className = 'mastery-style-actions';
  const current = model.name === style.name;
  const demo = model.category === 'Demo Style' && model.name === createDemo().name;
  const entries = styleEntries.filter(entry => entry.name === model.name && !entryDifficulties.get(entry)?.error);
  let selected = entries.length === 1 ? entries[0] : null;
  const load = document.createElement('button');
  load.type = 'button';
  load.className = 'small-button mastery-load-style';
  load.textContent = current ? 'Return to practice' : 'Load style';
  load.setAttribute('aria-label', `${load.textContent}: ${model.name}`);
  if (!current && entries.length > 1) {
    const source = document.createElement('select');
    source.disabled = busy || transport.mode !== 'stop';
    source.setAttribute('aria-label', `Source for ${model.name}`);
    source.append(new Option('Choose a source…', ''), ...entries.map((entry, index) =>
      new Option(`${entry.category} · ${entry.relativePath || entry.url || entry.name}`, String(index))));
    const matches = entries.filter(entry => entry.category === model.category);
    if (matches.length === 1) {
      selected = matches[0];
      source.value = String(entries.indexOf(selected));
    }
    source.addEventListener('change', () => {
      selected = source.value === '' ? null : entries[Number(source.value)];
      load.dataset.available = String(Boolean(selected));
      updateTransport();
    });
    actions.append(source);
  }
  load.dataset.available = String(current || demo || Boolean(selected));
  load.disabled = busy || transport.mode !== 'stop' || load.dataset.available !== 'true';
  load.addEventListener('click', () => {
    if (busy || transport.mode !== 'stop') return;
    if (current) {
      $('mastery-dialog').close();
    } else if (selected) {
      void loadLibraryStyle(selected);
    } else if (demo) {
      try {
        setStyle(createDemo());
        $('mastery-dialog').close();
        notify('Demo style restored. Select a practice track and section.');
      } catch (error) { reportError(error); }
    }
  });
  actions.append(load);
  if (!current && !demo && !entries.length) {
    const unavailable = document.createElement('span');
    unavailable.className = 'mastery-source-status';
    unavailable.textContent = 'Source unavailable. Import this style or reconnect its folder in style.';
    load.title = unavailable.textContent;
    actions.append(unavailable);
  }
  body.append(actions);
  const familyRow = document.createElement('div');
  familyRow.className = 'mastery-family-row';
  familyRow.append(...Object.entries(STYLE_PARTS).map(([part, label]) => familyPill(label, model.parts[part])));
  body.append(familyRow);
  if (model.legacy) {
    const legacy = document.createElement('p');
    legacy.className = 'mastery-legacy';
    legacy.textContent = 'Legacy style scores and trophies are preserved. Detailed section and instrument mastery starts fresh.';
    body.append(legacy);
  }
  if (model.sections.length) {
    const sections = document.createElement('div');
    sections.className = 'mastery-section-list';
    sections.replaceChildren(...model.sections.map(renderMasterySection));
    body.append(sections);
  } else {
    const empty = document.createElement('p');
    empty.className = 'mastery-empty';
    empty.textContent = 'Load this style again to discover its playable sections and instruments.';
    body.append(empty);
  }
  details.append(summary, body);
  return details;
}

function renderMasteryDialog() {
  const view = buildMasteryView(mastery, currentMasteryCatalog);
  const eligibleStyles = view.styles.filter(item => item.totalTracks > 0);
  const masteredCount = eligibleStyles.filter(item => item.hero).length;
  const trophyKeys = Object.keys(mastery.trophies || {});
  const trophyCount = trophyKeys.length;
  const total100Count = mastery.stats?.total100Loops || 0;

  $('mastery-stat-mastered').textContent = `${masteredCount} / ${eligibleStyles.length}`;
  $('mastery-stat-trophies').textContent = `${trophyCount} / ${TROPHIES.length}`;
  $('mastery-stat-flawless').textContent = String(total100Count);

  const stylesList = $('mastery-styles-list');
  stylesList.replaceChildren(...view.styles.map(renderMasteryStyle));

  const grid = $('trophies-grid');
  grid.replaceChildren(...TROPHIES.map(trophy => {
    const isUnlocked = Boolean(mastery.trophies?.[trophy.id]);
    const card = document.createElement('div');
    card.className = `trophy-card ${isUnlocked ? 'unlocked' : 'locked'} ${trophy.category === 'Secret' ? 'secret' : ''}`;

    const icon = isUnlocked ? trophy.icon : '🔒';
    const title = !isUnlocked && trophy.category === 'Secret' ? 'Secret Award' : trophy.title;
    const desc = !isUnlocked && trophy.category === 'Secret' ? (trophy.secretHint || 'Keep grooving to discover this hidden trophy.') : trophy.description;
    const badgeText = isUnlocked ? 'Unlocked' : trophy.category;
    const badgeClass = isUnlocked ? 'badge-unlocked' : trophy.category === 'Secret' ? 'badge-secret' : 'badge-locked';

    card.innerHTML = `
      <span class="trophy-card-icon">${icon}</span>
      <div class="trophy-card-content">
        <div class="trophy-card-header">
          <strong class="trophy-card-title">${title}</strong>
          <span class="trophy-badge ${badgeClass}">${badgeText}</span>
        </div>
        <p class="trophy-card-desc">${desc}</p>
      </div>
    `;
    return card;
  }));
}

function updateProgressAccount() {
  const signedIn = Boolean(progressAccount);
  const disabled = progressAuthBusy || busy || transport.mode !== 'stop';
  const name = progressAccount?.displayName?.trim() || progressAccount?.email?.split('@')[0] || 'User';
  const parts = name.split(/\s+/);
  const initials = parts.length > 1 ? Array.from(parts[0])[0] + Array.from(parts.at(-1))[0] :
    Array.from(parts[0]).slice(0, 2).join('');
  $('header-account').textContent = signedIn ? initials.toUpperCase() : 'login';
  $('header-account').title = signedIn ? `Account: ${name}` : 'Sign in with Google and sync progress';
  $('header-account').setAttribute('aria-label', signedIn ? `Account: ${name}` : 'login');
  $('header-account').disabled = disabled || !firebaseSession;
  $('header-logout').hidden = !signedIn;
  $('header-logout').disabled = disabled;
  $('progress-account-name').textContent = signedIn ?
    `Signed in as ${progressAccount.displayName || progressAccount.email || 'Google user'}` : 'Not signed in';
  $('progress-sign-in').hidden = signedIn;
  $('progress-sign-in').disabled = disabled || !firebaseSession;
  $('progress-sign-out').hidden = !signedIn;
  $('progress-sign-out').disabled = disabled;
  $('progress-merge-option').hidden = signedIn;
  $('progress-merge-guest').disabled = disabled;
  $('progress-sync-retry').hidden = progressCloudStatus !== 'error' && !(signedIn && progressCloudStatus === 'loading');
  $('progress-sync-retry').disabled = disabled;
  const messages = {
    initializing: 'Checking sign-in. Signed-out progress stays in this browser only.',
    local: 'Progress is saved in this browser only. Sign in to sync across devices.',
    loading: 'Waiting for the cloud. You can keep practicing with local account progress.',
    pending: 'Cloud save pending. Keep this page open until progress is synced.',
    saving: 'Syncing progress. Keep this page open.',
    synced: 'Progress synced. Use this Google account on your other devices.',
    error: 'Sync unavailable. Progress remains in this session; local saves are still attempted. Check the error message and retry.',
  };
  $('progress-sync-status').textContent = progressAuthBusy ? 'Updating sign-in...' : messages[progressCloudStatus];
}

function applyAccountProgress(state) {
  mastery = state;
  const unlocked = progressAccount ? evaluateTrophies(mastery) : [];
  const higherLevel = leafProgress(mastery, selectedMasteryContext()).highestLevel > progression.level;
  if (transport.mode === 'stop' && (progressRestorePending || higherLevel)) {
    progressRestorePending = false;
    resetProgress();
    rebuild();
  } else if (higherLevel) {
    progressRestorePending = true;
  }
  updateDensity();
  updateMasteryBadge();
  if ($('mastery-dialog').open) renderMasteryDialog();
  if (unlocked.length) {
    progressSync.save(mastery);
    notify(`Trophies unlocked from synced progress: ${unlocked.map(trophy => trophy.title).join(', ')}.`);
  }
}

async function initializeProgressSync() {
  try {
    firebaseSession = await import('./firebase-progress.js');
    progressSync = new ProgressSync({
      backend: firebaseSession.progressBackend,
      storage: localStorage,
      onProgress: applyAccountProgress,
      onStatus: status => { progressCloudStatus = status; updateProgressAccount(); },
      onError: error => reportError(new Error(`Progress sync: ${error.message}`)),
    });
    firebaseSession.observeAccount(user => {
      if (user?.uid === progressAccount?.uid) {
        if (!user) progressCloudStatus = 'local';
        updateProgressAccount();
        return;
      }
      stopPractice();
      progressAccount = user;
      progressRestorePending = true;
      if (user) {
        const guest = pendingGuestProgress;
        pendingGuestProgress = null;
        progressSync.connect(user.uid, guest);
      } else {
        progressSync.disconnect();
        progressCloudStatus = 'local';
        applyAccountProgress(loadMastery());
      }
      updateProgressAccount();
    }, error => {
      progressCloudStatus = 'error';
      reportError(new Error(`Could not restore Google sign-in: ${error.message}`));
      updateProgressAccount();
    });
  } catch (error) {
    progressCloudStatus = 'error';
    reportError(new Error(`Could not initialize progress sync: ${error.message}`));
    updateProgressAccount();
  }
}

$('progress-sign-in').addEventListener('click', async () => {
  if (!firebaseSession || progressAuthBusy || busy || transport.mode !== 'stop') return;
  pendingGuestProgress = $('progress-merge-guest').checked ? structuredClone(mastery) : null;
  progressAuthBusy = true;
  updateProgressAccount();
  try { await firebaseSession.signIn(); }
  catch (error) {
    pendingGuestProgress = null;
    reportError(new Error(`Google sign-in failed: ${error.message}. Check authorized domains or allow the sign-in popup.`));
  } finally {
    progressAuthBusy = false;
    updateProgressAccount();
  }
});
async function logOutOfProgress() {
  if (!firebaseSession || progressAuthBusy || busy || transport.mode !== 'stop') return;
  progressAuthBusy = true;
  updateProgressAccount();
  try {
    await firebaseSession.logOut();
    notify('Signed out. Account progress stays in its local cache; sign in to the same account to retry any pending cloud saves.');
  } catch (error) { reportError(new Error(`Could not sign out: ${error.message}`)); }
  finally {
    progressAuthBusy = false;
    updateProgressAccount();
  }
}
$('progress-sign-out').addEventListener('click', logOutOfProgress);
$('header-logout').addEventListener('click', logOutOfProgress);
$('header-account').addEventListener('click', () => {
  $('open-mastery').click();
  (progressAccount ? $('progress-account-name') : $('progress-sign-in')).scrollIntoView({ block: 'nearest' });
  if (!progressAccount) $('progress-sign-in').focus();
});
$('progress-sync-retry').addEventListener('click', () => {
  if (progressAuthBusy || busy || transport.mode !== 'stop') return;
  if (progressAccount) progressSync.connect(progressAccount.uid, mastery);
  else if (!progressSync) void initializeProgressSync();
  else {
    progressCloudStatus = 'local';
    updateProgressAccount();
    notify('Try Sign in with Google again.');
  }
});
window.addEventListener('online', () => {
  if (progressAccount) progressSync.connect(progressAccount.uid, mastery);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && progressAccount) void progressSync.flush();
  if (!document.hidden) void autoReconnectMidi();
});
window.addEventListener('focus', () => void autoReconnectMidi());

setStyle(style, { remember: false });
libraryReady = loadLibrary();
void libraryReady.then(restoreFolderOnVisit);
void restoreLastPracticeStyle();
void autoReconnectMidi();
updateDevices();
updateMasteryBadge();
void initializeProgressSync();
animate();
