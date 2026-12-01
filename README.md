# Style Trainer

A local-first music practice app built with vanilla JavaScript, VexFlow, Web MIDI,
and FluidSynth WebAssembly (`js-synthesizer` AudioWorklet).

## Hosted app and first visit

The public edition is designed for
[GitHub Pages](https://stevedeeds.github.io/style_trainer/) with source at
[SteveDeeds/style_trainer](https://github.com/SteveDeeds/style_trainer).

### Progress and Google sign-in

**login → Sign in with Google** enables Firebase progress sync. The header
shows your initials and **logout** when signed in; click the initials to view
your account controls in **Mastery**.
Use the same Google account on localhost and the hosted app, including other
browsers and computers. Signed-out practice still works without an account,
with mastery saved only in that browser's site storage. Browser profiles,
localhost ports and the hosted site have separate local storage.

The sign-in checkbox explicitly merges this browser's signed-out progress into
the chosen account. Uncheck it on a shared computer if that progress is not yours.
Automatic restoration of a remembered sign-in does **not** import signed-out
progress. Each account has a separate local cache. Signing out returns to the
browser's original signed-out progress; it does not delete cloud achievements.
Signing in is remembered on that browser, so sign out on shared computers.

Scores, unlocked levels, section/instrument mastery and trophies merge rather
than overwrite achievements from another device. New perfect-loop counts use
per-session counters so concurrent devices add without counting the same saved
loop twice. Pre-sync historical counts merge by maximum, because their original
loops have no unique identity. Live streaks and unfinished qualifying-loop
counts do not combine across devices. Existing style-name/section/track
identities are retained; different files with the same identities are not
distinguished automatically.

Only progress (including style, section and track names) is sent to Firebase.
Imported music files, SoundFonts, remembered folders, MIDI preferences, audio
settings and the current exercise are not synchronized. No Firebase Analytics
is initialized. Google/Firebase handle authentication. Local account progress
continues while offline; sync waits for server access and errors are reported.
Use **Retry sync** after an error or when waiting for the cloud. Keep the page
open until **Progress synced** before switching devices. Pending local progress
can sync the next time the same account signs in; clearing browser data before
that loses unsynchronized changes.

#### Firebase console setup (required before cloud sync works)

The web app uses project **style-trainer-45bc0** for both editions. Its public
web configuration is in `src/firebase-progress.js`; this is not an administrator
credential. Never add service-account keys to the repository.

1. Keep the project on the **Spark** plan without enabling billing.
2. In **Authentication → Sign-in method**, enable **Google**, choose the support
   email and save.
3. In **Authentication → Settings → Authorized domains**, add
   `stevedeeds.github.io`, `localhost` and `127.0.0.1`. Enter hostnames only,
   not `/style_trainer/` or port numbers. New projects do not automatically
   authorize localhost. Allow the Google sign-in popup in your browser.
4. Create the **Cloud Firestore** default database in **Standard edition**,
   production mode, in an appropriate region.
5. In **Firestore → Rules**, replace the rules with the contents of
   [`firestore.rules`](firestore.rules), then **Publish**. These rules allow
   only the authenticated owner to access
   `users/{uid}/progress/mastery`; all other client paths are denied. Do not
   use test-mode rules or grant public access.
6. After deployment, sign in locally and check **Progress synced**. Sign in
   with the same account at the hosted URL and verify the mastery view.
   Record new progress there and confirm it appears locally too.

Firestore writes are debounced and use transactions to merge concurrent saves.
Progress is stored in one bounded JSON payload per user (750,000 UTF-8 bytes
maximum); an oversized or malformed save is reported rather than replacing
cloud data. Firebase free quotas still apply: monitor usage, especially on a
public app. Security rules prevent cross-account access but are not an
anti-abuse/rate-limiting system. See
[Firestore quotas](https://firebase.google.com/docs/firestore/quotas).

Focused sync tests run with
`node --test tests\mastery.test.js tests\progress-sync.test.js`.
The rules test skips unless a Firestore emulator is running. With Java and
Firebase CLI installed, validate the actual access rules against a local demo
project (not production):

```powershell
firebase emulators:exec --only firestore --project demo-style-trainer "node --test tests\firebase-rules.test.js"
```

`firebase.json` configures that emulator and the rules file; it does not
configure or replace GitHub Pages hosting.

Firebase SDK 12.10.0 retains this project's Node 20/22 compatibility; SDK 13
requires a higher Node floor. The gRPC override pins a patched transitive Node
dependency; the browser build uses Firestore's browser transport, not gRPC.

### First visit

1. Start with the built-in **Midnight Pocket** demo.
2. Press **Play**, **Step** or **Record**, then choose **Load starter sounds**.
   GeneralUser GS is approximately 31 MiB and loads directly into the app.
   There is no ZIP extraction, file moving or download-folder setup.
3. Validated starter sounds are saved in this browser when storage is available.
   Later visits reuse those bytes after a playback gesture. Devices & Audio
   shows the cache state and **Remove saved starter sounds** clears the saved
   copy without stopping already loaded sounds.
4. Alternatively, select an existing licensed `.sf2` from Downloads using
   **Load .sf2**, or explicitly enable **Preview synth** (not GM-quality).
5. **style → Open style folder** lists your extracted collection,
   grouped by subfolder, with preview on selection and **Load style** to practice.
   **Import style** still loads a single file. Copied private Yamaha styles
   are not included in the public edition.

On desktop Chrome/Edge, folder browsing requests **read-only** access to the
folder you explicitly choose. The app remembers a folder handle in local
IndexedDB storage (not cookies or uploaded file contents). On later visits
the list returns if permission remains granted; otherwise click **Open
remembered folder** and approve access. **Forget folder** removes the stored
reference and folder list, without deleting files or changing the loaded
exercise. Moving/deleting the folder or clearing browser storage can require
selecting it again. Other browsers use a session-only folder import.

A single imported file does not expose its parent directory or allow the
app to discover sibling files. Choose the collection folder explicitly.
Supported files are `.sty`, `.prs`, `.sst`, `.mid` and `.midi`; subfolders are
included and file contents are read only when previewing/loading a style.

The style drawer links to [JJazzLab's resources](https://www.jjazzlab.org/en/resources/).
Its user-style ZIP is described as free to download, but no redistribution
license was found in the archive. We do not mirror it. Check the source's terms,
extract a downloaded collection on your device, and import individual `.sty`,
`.prs` or `.sst` files. ZIP and `.bcs` import are not currently supported.

Downloads can be cancelled or retried. Storage errors are reported; audio can
still work for the current session without saved bytes. Browser storage can be
cleared or evicted and is not shared between browsers/devices. The app does not
silently install files under a user folder, upload imported files, or promise
offline application operation. The hosted starter bank can be cached, and a
local copy of the last loaded style (including imported styles) is saved in
IndexedDB for the next visit. Loading another style replaces that one copy;
auditioning a library entry does not replace it. The style restores while stopped,
without requiring its original file or folder. Imported SoundFonts are not
copied into storage. Clear browser site data to remove the remembered style.
Storage/restore failures are reported, and manual style loading remains available.
Remembered folder
handles allow styles to be read again from the chosen directory with permission.

Use current desktop Chrome or Edge for Web MIDI and a connected controller.
GitHub Pages provides HTTPS; MIDI permission and a user gesture for audio are
still required. On-screen keys are available without a MIDI device.
After the first successful **Connect MIDI**, the selected input and LED output
are remembered in this browser, including an explicit Off selection. On later
visits the app reconnects automatically only if MIDI permission is already
granted; otherwise use **Connect MIDI**. It prefers the saved port ID, or a
unique matching name and manufacturer if the ID changed. Missing devices are
not replaced with an unrelated controller; plugging the remembered device
back in reconnects it. The app also retries when MIDI permission changes or
you return to the page, so a delayed permission grant does not require a reload.
Gray icons explain whether setup, permission, or a remembered device is missing.
Device preferences and permissions belong to the browser profile and exact
site origin (including the localhost port).
Automatic reconnection does not start audio, download
sounds, or open a permission prompt.
Once sounds are loaded (or Preview is explicitly enabled), MIDI notes are
audible in every mode, including Stop. Correct and incorrect pitches both use
the selected practice track's instrument; accuracy changes notation/feedback,
not the instrument. With no identifiable instrument, monitoring defaults to
GM acoustic piano. Connecting MIDI without sounds opens sound setup in the
public edition; MIDI input alone cannot download audio without a user choice.
After a remembered MIDI port reconnects, the first note automatically loads
the local SoundFont or previously saved starter sounds. If the browser blocks
audio activation, click or tap the page once when prompted. Notes released
while sounds load are not played late; notes still held begin sounding when
ready. This does not start practice playback. Unsaved public starter sounds
still require an explicit choice, and loading errors are shown with a retry.

The speaker and keyboard icons in **Devices & Audio** are neutral before setup,
orange with a spinning circle while audio loads or MIDI connects, and green when
ready. Red slashed icons indicate a failed operation, not an unloaded SoundFont
or an unselected MIDI input. Hover over an icon for its status or failure details.

In **Choose your style**, selecting a library entry auditions its Main A
section once over four bars of **C - G - Am - F**, with all parts at full
density. Importing a style or restoring the demo in that menu also auditions
it. Library selection previews without replacing the exercise; **Load style**
applies the selection. Closing the menu, selecting another style, starting
practice, or pressing **Stop** ends the preview.

Click a notation notehead (or focus it and press Enter/Space) to hear that
individual note with its source instrument and sounding pitch. Bass notes
sound one octave below their written pitch; drums retain their assigned
sound. These auditions do not score input or advance a level. Load sounds or
enable Preview synth first; if sound setup opens, repeat the selection/click
after choosing sounds.

Hi-hats use distinct notation symbols: **X** for closed hi-hat (MIDI 42),
an **X below the staff** for pedal hi-hat (MIDI 44), and a **circled X**
for open hi-hat (MIDI 46). A key beneath drum notation explains these symbols;
hovering a notehead identifies its MIDI key. These display changes do not
change the controller keys, sounds, or scoring.

Drum notation covers all General MIDI percussion sounds (35–81). Kick and snare
use oval heads; side stick/cross-stick (37) uses an X in the snare's space.
Six toms have distinct ascending staff positions. Ride, crash, china and splash
use X heads, while ride bell uses a diamond. Auxiliary percussion is explicitly
labeled above the notes; unmapped kit-specific sounds show their MIDI number
rather than an anonymous generic drum. A collapsible visual key shows only
the sounds used in the exercise, and notehead tooltips and pad labels name them.
Acoustic/electric versions of the same drum intentionally share its position.
The layout follows common drum-chart conventions, not a universal standard:
[Drumeo's notation guide](https://www.drumeo.com/beat/how-to-read-drum-music/)
explains publisher variations and modern combined-voice notation;
[OnlineDrummer's drum key](https://www.onlinedrummer.com/pages/drum-key)
describes drum/cymbal positions and cross-stick technique. Extra percussion
positions are this application's labeled convention. Existing simplified rhythm,
controller pitches, sound selection, and scoring remain unchanged; MIDI
velocity alone is not reinterpreted as ghost-note, rimshot, or accent technique.

The **88-key piano** below the score is a display-only indicator, not a touch
keyboard. It always shows the full A0-C8 range (MIDI 21-108). Green keys show
the selected practice track's target notes at their sounding pitches, including
CASM retuning; blue outlines show held MIDI or on-screen-pad input. In **Step**
mode the entire waiting shape stays highlighted until you complete it. **Record**
still shows the target notes even though the target audio is muted. While stopped
or counting in, the first shape is shown. Rests clear target highlights during
playback, and notes outside the piano range are named beneath it. The separate
**On-screen keys** toggle still controls the playable pads.

GeneralUser GS by S. Christian Collins has its own
[license](public-release/licenses/GeneralUser-GS-LICENSE.txt), not the app's MIT
license. See the [author's page](https://www.schristiancollins.com/generaluser)
and [third-party notices](THIRD-PARTY-NOTICES.md). We serve our own authorized
copy rather than hotlinking the author's downloads. The license notes
uncertainty about the historical origins of some samples; preserve that notice.

## Run

Requires Node.js 22.13+ (or Node.js 20.19+ / 24+).

**This Windows workspace is ready to run:** a private portable Node.js 22 runtime
is installed under `.tools\node` (ignored by Git), along with the npm dependencies
and the supplied SoundFont. Launch using **Tasks: Run Task → Style Trainer: dev**
in VS Code, or:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
```

The root `start.ps1` starts the local development server; press Ctrl+C to stop it.
It delegates to `scripts\run.ps1`, which also accepts `test`, `build`, `publish`,
`lint`, `preview`, and `install`. It uses the
local runtime when available, otherwise Node on PATH. For a fresh checkout with
Node already installed:

```powershell
npm install
npm run dev
```

Open the localhost URL printed by Vite in Chrome or Edge. No backend, account,
or cloud upload is required for signed-out practice. Google sign-in optionally
uploads progress to Firebase, not MIDI or SoundFont data.
The UI font is fetched from Google Fonts; system sans-serif fonts work offline.

```powershell
npm test
npm run lint
npm run build
npm run preview
```

`node --test tests\yamaha.test.js` includes a RocknRoll matrix covering all
12 major keys, all seven diatonic seventh chords per key, and every section.
It prints the resulting Main A bass phrases for each key/chord, checks both
targets and backing against the key and CASM pitch limits, and verifies that
Bypass phrases and drums remain unchanged. Authored chromatic offsets are
tested separately, not forced into the destination scale. The real-style
tests explicitly skip when the private
`public/styles/Pop&Rock/RocknRoll.sty` fixture is absent; the synthetic chromatic
tests still run. With the portable Windows runtime, replace `node` with
`.\.tools\node\node.exe`.

ESLint checks application code, tests, build scripts and configuration for
unused variables, unreachable code and common correctness mistakes. Generated
assets and vendored synthesizer code are excluded. Run **Style Trainer: lint**
from VS Code or `scripts\run.ps1 lint` with the portable Windows runtime.
The Pages workflow runs lint before tests and publication. Density helpers stay
private to `src/training.js`; exported APIs are the functions used by the app
or regression tests. Keep behavior changes covered by focused regression tests.

The install script copies the FluidSynth and synthesizer worklet assets into
`public/synth`. These generated files are ignored by Git and included in builds.
Local development uses the web server root. The public build supports the
GitHub Pages project prefix, including library and AudioWorklet assets.

## Safe publication

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run.ps1 publish
```

Or run `npm run build:public`. The publication build uses an explicit separate
public asset directory and checks its output. It never includes local
`public\styles`, `public\library.json` or `public\soundfonts\default.sf2`, even
when those ignored files are present locally. The normal `build` command is
for local/private use and **must not** be uploaded as the public site.

The public asset manifest intentionally has an empty style library and names
only the pinned starter SF2. `PAGES_BASE` defaults to `/style_trainer/`; set it
explicitly if publishing under another project name.

The Pages workflow installs locked dependencies with `npm ci`, runs tests,
builds the audited public artifact, and deploys through GitHub Actions from
`main`. Select **GitHub Actions** as the repository's Pages publishing source.
No access token belongs in source or the workflow.
Committing locally does not update the hosted app: **push to `main`** to trigger
publication. The new version goes live only after lint, tests, the public build
and deployment succeed. Pushing a different branch does not deploy it.

GitHub Pages has a 1 GB site limit and a 100 GB/month soft bandwidth limit.
The ~31 MiB starter bank fits; repeated downloads still consume bandwidth.
Private styles are excluded because redistribution permission is unknown,
not because of file size. The private ~340 MiB bank also exceeds GitHub's
ordinary 100 MiB individual-file limit.

Original code is MIT-licensed. Third-party synth binaries and SoundFont data
retain their own licenses and source-distribution requirements. Preserve the
published notices and corresponding-source materials when redistributing.

## SoundFont

The local setup uses a private copy of the supplied
`Virtual_Musician\soundfonts\JJazzLab-SoundFont.sf2` at
`public\soundfonts\default.sf2`. In local development it loads on the first playback gesture. This
~340 MiB bank may take several seconds to initialize and uses substantial memory.
Use **Load local SoundFont** to load the copied bank explicitly before playback.
You can load another licensed GM `.sf2` with **Load .sf2**, or explicitly choose
**Preview synth** before playback for lightweight oscillator audio (not GM-quality).

For a fresh checkout, load your own `.sf2` through the UI or copy one locally:

```powershell
New-Item -ItemType Directory -Force public\soundfonts
Copy-Item "C:\path\to\your\licensed-bank.sf2" public\soundfonts\default.sf2
```

SoundFonts are ignored by Git. **Do not distribute the bank or a build containing
it without checking its separate redistribution license.** `npm run build`
includes any files placed in `public`. The other project's MIT license does not
automatically grant rights to third-party SoundFonts.

## Local style library

This workspace contains **105 `.sty` files** copied from
`C:\Users\steve\JJazzLab\Rhythms` into `public\styles`, preserving their category
folders. Choose a title in **Style library**, then click **Load style**. The
library is served locally; imports from other locations still work.
Only `.sty` files were copied, not the `.prs`, `.sst`, `.bcs`, or `.mid` files.

To rebuild this private library and copy/verify the SoundFont:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\copy-library.ps1
```

The script accepts `-StylesPath` and `-SoundFontPath` overrides. It generates
`public\library.json` with URL-encoded category paths. The copied styles and
manifest are ignored by Git but included in production builds. Check the
styles' redistribution rights before sharing these assets or a build.
Missing library assets produce an explicit error; file import remains available.
Validation of the supplied library found invalid MIDI data bytes in
`CoolBand.S053.sty`, `J-PopHit1_TyPrems.S851.sty`, and
`JazzBluesSimple.S740.sty`. These copies are preserved unchanged; loading them
reports the invalid byte's file offset instead of silently altering the data.
The other 102 styles parse successfully.

## Practice

Bars share continuous staff lines within each row. The playhead and red input
markers follow the engraved note spacing, including unequal rhythmic spacing.

- **Skip ahead:** while stopped, click any density level tile without earning
  the easier levels first. Eligible recordings earn the same credit: three
  full-pattern loops scoring ≥80% at normal tempo on Level 4 master that
  section/instrument, including its easier levels. Selection alone earns no credit.
  This resets recent scores and the qualifying-loop count. Tiles are disabled
  during playback or asset loading.
- **Style section:** the dropdown beneath the active style name selects parsed
  Yamaha sections such as Main A, Intro B, Fill, or Ending. The demo only contains
  Main A; available sections depend on the loaded file.
- **Play**: hear the reduced target arrangement plus non-target backing parts.
  Native MIDI note-on/off messages light the target notes on the selected output.
- **Solo practice track**: while stopped, toggle this to mute all other style
  tracks. Play/Step use only the selected density's target notes. Record still
  mutes the target and keeps its count-in/metronome; your input remains audible.
  Solo does not change scoring, level-up eligibility or the source arrangement.
- **Click**: enables the steady beat in Play/Step/Record (default on). Choose
  **Clave** or **Side stick**. These are independent synthesized percussion
  timbres, so they do not replace or reprogram any style track's SoundFont kit.
  Step pauses the click while waiting for input. Record always has an audible
  one-bar count-in, even with Click off. Controls can be changed while stopped.
- **Randomize chords**: generates one chord per parent exercise
  bar in the selected **Progression key**, major/natural-minor, choosing roots
  randomly from the first six scale tones without immediate repeats.
  Each bar independently chooses 50% triads, 40% sevenths, 5% ninths and 5% sus4.
  Ninths include the seventh (maj9, m9 or 9); sus4 replaces the third and has
  no seventh. If a standard ninth or sus4 would introduce an outside-key note,
  that choice becomes a diatonic seventh instead, so actual seventh frequency
  can exceed 40%. For example, Em9 and Fsus4 become Em7 and Fmaj7 in C major.
  B-root chords are excluded in C major. Minor keys also use their first six
  scale tones, retaining their diatonic qualities (including diminished ii
  triads and half-diminished ii sevenths).
  Chord voices follow the chosen quality: triads omit the seventh and sus4
  omits the third. Four-voice ninth voicings omit the fifth to retain source
  note counts; sparse source parts need not sound every chord tone.
  Loading a Yamaha style (`.sty`, `.prs` or `.sst`) automatically starts with a
  random progression in C major instead of repeating its common Cmaj7 source
  chord. Loading a standard MIDI file (`.mid` or `.midi`) keeps the chords
  inferred from that arrangement.
  Yamaha parts use their section/source-channel CASM source chord and
  transposition policies, not a chord guessed from the other instruments.
  Root Trans Bass/Melody maps source scale degrees to the destination chord's
  key-aware scale, retaining chromatic offsets: RocknRoll's
  C-E-G-A bass becomes A-C-E-F over Am7 in C major. Root Fixed Chord parts
  (e.g. its piano and organ) use nearest destination chord tones in their
  original register. Drums and Bypass parts do not transpose.
  High Key and per-part note limits apply; out-of-range notes move by octaves.
  Source velocities and instrument programs remain unchanged. Source onsets and
  durations are retained except that Pitch Shift / Pitch Shift to Root notes
  become new playable attacks at bar-level chord changes when their pitch changes.
  Common notes and unchanged chords stay held; the new attacks appear in
  notation and are included in Step and Record targets.
  Ordinary MIDI without Yamaha policies retains heuristic reharmonization.
  Progression key defaults to the file's key when present, otherwise the selected
  part's source chord tonic/quality, or explicitly C major if neither exists.
  A missing SMF key signature is not confused with a missing Yamaha source
  chord: the header shows **Source chord**, e.g. Cmaj7, when available.
  The progression stays fixed over
  loops and density/track changes; press the button again for a new one.
  Selecting another section generates a fresh random progression in the selected
  Progression key, even after restoring source harmony.
  Changing style uses the loading defaults above; changing parent bar count
  restores original harmony.
  **Restore harmony** also returns to the untouched source.
  Randomized exercises count toward level-up at full-pattern, normal-speed
  settings. Changing harmony resets the qualifying-loop count while preserving
  unlocked levels. One-bar drills remain practice-only; reduced-speed full
  patterns can advance through the speed ladder described below.
  One-bar drills use that original pattern bar's
  generated chord. Harmony controls can be changed while stopped.
- **Step**: the clock freezes at each target onset. Melodic chord notes must be
  held together; simultaneous drum targets can be tapped sequentially.
- **Record**: audible one-bar count-in and a steady metronome, continuous real-time
  loops, target part muted.
  MIDI note-on timestamps are matched one-to-one against target pitches within
  **±1/16 note** (half credit), with full credit within **±1/32 note**,
  shown as **blue for close (half credit)** and **green for perfect (full credit)**.
  Hits just before or after a loop boundary are included. An early downbeat in
  the last bar belongs to the next loop, and its correct-note highlight
  remains visible when that loop starts. Note-offs are
  not scored. Duplicate same-pitch targets at one onset are one required input.
  Accuracy is `credited points / (expected notes + extra inputs) × 100`.
  Recent six loops' scores and raw note-on timestamps/timing offsets are held in
  browser memory; they are not uploaded or saved as MIDI files.
- **Stop** resets the position and silences audio and LED feedback.
- **Loop** defaults to on; switching it off finishes the current pass, including
  the quiz's final ±1/16-note scoring grace window.
- **Three eligible loops each scoring ≥80%** unlock the next density
  layer without stopping recording. Once scoring's final ±1/16-note grace
  window closes, the **next bar's downbeat** starts one full bar of clicks only
  at the outgoing tempo, even with Click off. Backing is silenced for that bar,
  then the new density or tempo starts its full pattern on the following downbeat.
  Any outgoing partial pass and the click-only bar are not scored.
  Mastering **Level 4 at 100%** saves a
  checkmark on its tile, plays an in-key trumpet-style fanfare, and starts
  **Play by memory** without stopping, hiding the last bar first.
  Each single loop scoring **≥80%** hides another bar; a loop **below 80%**
  restores one bar (never more than the full pattern). Pass a loop with every
  bar hidden to start **125% bonus speed**, still entirely by memory.
  Hiding or restoring bars updates the existing score without rebuilding the
  notation, restarting backing, or resetting the playback clock. If a bar has
  already started before its visibility changes, that partial-memory pass does
  not qualify; the next full pass uses the new visibility.
  Bonus-memory loops use the same one-bar hide/restore rule at 125%.
  Hidden bars show “Play by memory” instead of notation. Target piano highlights,
  controller guidance and upcoming-shape hints are hidden for those bars;
  held-input indicators, played-note feedback, backing and scoring remain.
  On-screen pads remain playable with a fixed set of the pattern's pitches.
  These loops **do not need to be consecutive**: lower
  scores do not remove earned qualifying loops, and a high average alone does
  not count as three qualifying loops.
  Each changed speed or density starts a fresh qualifying-loop count; results
  from the outgoing settings do not count toward the new settings.
  Changing style, section, track, or pattern
  length reloads that section/track's saved density and resets its qualifying
  count; stopping or switching modes also resets the count.
- **Loop range** selects any one bar of the current 1–8-bar pattern, including
  the last bar. Notes and backing are clipped to that bar and repeated. Notes
  sustained across its starting boundary begin at the drill's start.
- **Practice speed** selects 25%, 50%, 75%, 90%, 100%, or **125% bonus speed**
  of the header BPM. Bonus speed is freely selectable at any density level;
  no mastery or unlock is required.
  At full-pattern settings with the header BPM at least the section's original
  BPM, **50% → 75% → 100%** is a speed ladder. Three loops individually scoring
  **≥80%**, not necessarily consecutively, queue the next speed with a spoken encouragement sample, keeping the same
  density level and recording continuously.
  At 100%, the three qualifying loops pass the density level; the next density
  stays at 100%. Completing Level 4 instead starts the memory challenge. At manually selected
  125%, eligible density advances keep the selected bonus speed;
  outside the memory challenge, a three-loop average **below 60%** automatically eases the tempo one step
  (**125% → 100% → 75% → 50%**) with a spoken slowdown sample. Slowdowns preserve the density
  level and never go below 50%. At exactly 60% the tempo stays unchanged.
  Single-bar drills, a lowered header BPM, and manual 25%/90% speeds remain
  practice-only with no automatic advancement or slowdown.
  Tempo and drill changes preserve unlocked levels and reset the qualifying count;
  practice controls can be changed while stopped. Randomized harmony is also
  eligible for the speed ladder. With **Loop off**, the current pass still
  finishes and stops normally; automatic progression never forces looping on.
- **Sound effects** in **Devices & Audio** selects **Band leader** (default),
  **Video game**, or **None** while stopped. The preference is saved in this
  browser. Band leader plays the spoken samples described below at 40% gain;
  instrument, metronome, and fanfare levels are unchanged. Video game
  uses a short synthesized success cue, a longer achievement arpeggio, and
  rising/falling arpeggios for tempo changes. None mutes only these effects,
  not instruments or metronome clicks. Scoring and LEDs work in every mode.
  Video game and None do not fetch or decode encouragement samples.
  In either audible mode, Level 4 mastery replaces the ordinary achievement
  sound with a synthesized brass fanfare in the current major/minor key.
  It uses independent Web Audio voices, so backing instruments never change.
  If the key is unknown, the source harmony or played notes supply an inferred
  key; with no tonal information, a notification identifies the C-key fallback.
  None also mutes this fanfare. Mastery checkmarks survive reloads and slowdowns.
- **Band leader encouragement samples** in `public/samples` replace synthesized achievement
  noises. Only the 30 approved full-track clips are used; the 10 older
  reverberant clips have been removed. Browser copies are mono, 44.1 kHz,
  64 kbps MP3s. The approved clips' reference WAV originals live in
  `audio-source/band-leader`, outside the published assets.
  Lossless mono masters in `audio-source/band-leader-cleaned` use the approved
  MelBand Roformer De-Reverb Less Aggressive model by anvuew. They are
  level-matched to the originals with a 0.95 peak ceiling.
  Regenerate MP3s from these cleaned masters with `.\scripts\compress-samples.ps1` when FFmpeg is on PATH,
  or pass `-Ffmpeg 'C:\path\to\ffmpeg.exe'`. Add new filenames to the cue groups
  in `src/assets.js` so they are included in playback and public releases.
  De-reverb runs offline with `audio-separator`, not in the app. Its model and
  Python environment stay in ignored `.tools/dereverb`; neither is published.
  After processing the full track into `.tools/dereverb/full-track` with the
  `dereverb_mel_band_roformer_less_aggressive_anvuew_sdr_18.8050.ckpt` model
  (`--single_stem noreverb --output_format WAV --use_soundfile`),
  `node .\scripts\prepare-clean-samples.mjs` prepares the cleaned masters.
  Pass the FFmpeg executable path as its first argument if it is not on PATH.
  `audio-source/band-leader-segments.json` selects phrases from the
  checksum-verified full-track output. The required segment plan preserves
  the existing cue names and adds 25 ms of lead-in and a 150 ms tail.
  Only approved, confident full-track waveform matches are used;
  unmatched names are never guessed. Keep the referenced full-track output
  available when regenerating these masters.
  Convert compressed full-track inputs to PCM WAV before using
  `audio-separator --use_soundfile`; otherwise its input-subtype preservation
  can incorrectly try to write MP3 encoding into the WAV output.
  Each eligible pattern of four bars or more scoring **80% or higher**
  lights one of the three green progress LEDs. The first two qualifying loops
  play a short reaction such as "huh", "yeah", "groovy", or "right there";
  the third lights all three LEDs and plays a longer "let's go",
  "feel the pocket", "lock it in", or "yeah like that" achievement phrase.
  All three LEDs stay
  lit to celebrate while the new speed or density starts; the next
  scored loop shows the fresh qualifying count for the new achievement.
  Below-threshold loops do not play an achievement clip or remove earned LEDs.
  Tempo increases use "come on" or "pick it up"; slowdowns use "drop it back",
  "drop it down", or "lay back". Density changes alone do not play a tempo-change
  phrase. Each group varies its clips without repeating
  the last selection. Samples preload before Record, follow master volume,
  survive loop boundaries, and stop on explicit Stop. Only one encouragement
  clip plays at a time. Loading failures are shown rather than replaced with
  synthesized noises. The public build stages the same named samples.
- Optional on-screen note pads support touch, mouse, and the keyboard shortcut printed
  on each pad. Hold keys together for a chord. Pad shortcuts follow the next
  target shape and are a learning aid, not blind sight-reading assessment.

Connect your MIDI device with **Connect MIDI**, then select the input and LED
output ports. Web MIDI requires localhost/HTTPS and browser permission. No SysEx
is requested. Launchpad X must already use a compatible native note layout; the
app does not enter Programmer mode or remap pads. Other keyboards may have no
LED support. Selecting a normal synthesizer as LED output can produce extra audio.
The app stops when the tab is hidden rather than silently scoring throttled timing.

### Launchpad X LED setup

Novation documents native LED messages in **Lighting Custom Modes and Programmer
mode** via **LPX MIDI In/Out (second interface on Windows)**, not the LPX DAW port.
Factory Custom 3 and Custom 4 are lighting layouts. Channel 1 (`0x90`) sets a
steady palette colour; channel 2 flashes and channel 3 pulses. Note-off (`0x80`)
turns it off. The app already uses channel 1, without SysEx.

Port selection prefers a named Launchpad MIDI/second interface rather than DAW.
Verify the output manually if Windows uses ambiguous names. While stopped,
press a pad, then **Test LED**: the app echoes that note for 800 ms. This confirms
only that the message was sent; visually check whether the pad lights.

In Programmer mode note numbers are physical pad addresses (bottom-left = 11),
not a chromatic musical layout. Do not switch into it and expect the same bass
note mappings. Use a compatible Lighting Custom layout for practice and ensure
the selected layout contains the musical MIDI pitches being trained. Switching
channels alone does not resolve a port, layout, or unavailable-note mismatch.
The app does not change the device's mode automatically.

Sources: [Novation MIDI on Launchpad X](https://userguides.novationmusic.com/hc/en-gb/articles/24001489325330-MIDI-on-Launchpad-X)
and [Controlling the Launchpad X surface](https://userguides.novationmusic.com/hc/en-gb/articles/24001475492498-Controlling-the-Launchpad-X-surface).

### Troubleshooting zero accuracy

The workspace shows live input feedback; **Devices & Audio → MIDI diagnostics
& style metadata** shows each received pitch and its MIDI note number.
**Recent loops & scoring details** distinguishes no received
notes, pitches absent from the exercise, timing outside ±100 ms, and duplicate
presses. Hearing a sound confirms input but does not mean its pitch matched.
Launchpad layouts/octave settings must send the exact target MIDI note numbers:
for example a kick on MIDI 36 is not interchangeable with melodic C4 on MIDI 60.
The app does not silently remap notes or relax timing. Use Step to verify pitch
matching first, then Record to check timing against the metronome. The target
pads retain the current shape throughout its valid ±100 ms scoring window.

### Timing calibration

You hear the backing after the browser's audio output delay, so Record scores
your presses against when notes are *heard*, not when they were sent to the
synth. The browser-reported delay (`AudioContext.baseLatency + outputLatency`)
is compensated automatically, and the playhead and count-in follow the heard
audio. Bluetooth headphones and some USB/HDMI outputs add delay the browser does
not report: if every note reads consistently late (or early), record a loop
playing exactly with what you hear, then choose **Devices & Audio → Calibrate
from last recording**. It sets **Extra delay** to that loop's median offset and
remembers it in this browser. Wired headphones or speakers give the lowest delay.

## Notation-first workspace

The main screen prioritizes the score rather than setup cards. The compact
header contains style, section, practice track, key/source chord, base tempo
and pattern length. The practice toolbar keeps speed, range, Solo and Click
visible. Click the density indicators while stopped to inspect any level.
Accuracy, qualifying-loop count, next achievement and effective BPM sit above the
notation. Play/Step/Record/Stop/Loop and volume remain in the fixed bottom bar.

- **style** opens the categorized library, explicit Load button,
  Import style and Restore demo. Merely opening it does not load anything.
- **Devices & Audio** contains MIDI input/LED output, Connect MIDI, SoundFont
  loading, Preview synth and click timbre. Expand MIDI diagnostics & style
  metadata for received pitches, LED tests and authored transposition rules.
  The header shows a speaker for audio readiness (loaded SoundFont or selected
  Preview synth) and a piano keyboard for connected MIDI input. Unavailable
  connections are red with a slash; hover for details.
- **Chord progression** opens key selection, Randomize/Restore and the current chord
  progression; its trigger shows whether the harmony is original or randomized.
- **On-screen keys** is off initially for controller-first practice. Enable it
  to see playable pads and use their keyboard shortcuts. Hiding it releases
  held on-screen inputs without disabling MIDI or changing scoring.
- **Recent loops & scoring details** discloses score history and detailed
  rejection diagnostics. Current accuracy, input feedback, achievements and
  errors remain visible without opening it.
- **Mastery** opens a wide showcase with separate Style Mastery and
  Trophy Case tabs. Expanding a style reveals its sections and each playable
  instrument track without interrupting practice. While stopped, **Load style**
  opens that style from the library or connected style folder and closes the
  showcase without starting playback. If several sources share a name, choose
  the source first. Unavailable files must be imported again or their folder
  reconnected in **style**; saved mastery is retained. **Return to practice**
  closes the showcase for the already-loaded style without resetting it.
  **Practice guide** opens help from this showcase.
- **login** opens the sign-in and progress-merge controls in Mastery. Signed-in
  users see their initials instead, with a separate **logout** button.

**Choose your style** opens a large workspace overlay, leaving transport Stop
available. Search by style/folder name; sort by name, tempo, meter, difficulty,
or folder. Folder, tempo-band, meter, and difficulty buttons toggle filters:
no selection means all; multiple selections within a group are OR, and groups
combine with AND. Tempo buttons show BPM ranges (Largo <60, Adagio 60–75,
Andante 76–107, Moderato 108–119, Allegro 120–167, Presto 168+); these are
non-overlapping browsing bands, not authoritative performance markings.
Styles with multiple tempos/meters match any of their section values.
**Recent** restricts results to the last 10 styles loaded for practice, remembered
across visits. Previewing does not count. Recent combines with the other filters;
Clear filters turns it off. Same-named styles in different folders remain distinct.
Unreadable styles are excluded from playable search results and listed with
their error under **Excluded styles**. Original files are never deleted.
The browser rates library and folder entries locally when opened.
Selecting a style reveals its overall, section, grouped-part, and playable-track
difficulty. Section and Track selectors also show ratings; tracks silent in the
selected section are omitted, and entirely silent sections are disabled.
Ratings describe the full-density source pattern, not a reduced practice level
or speed. Easy means eighth-note attacks or slower, Medium means sixteenths,
and Hard means thirty-seconds or faster. MIDI note duration does not affect
the rating. Performance offsets within 1/32 of a quarter note are grouped as
one attack; small timing deviations and eighth/sixteenth triplet spacing are
recognized rather than mistaken for thirty-second runs. A harder spacing is
recurring when it appears at least three times and in at least 35% of a track's
onset gaps (or all gaps in a short repeating loop); rarer harder attacks appear as a
separate fills label. Loop-boundary spacing counts too. Simultaneous notes count
as one attack; a single-note loop is rated by its repeating loop interval.
Different tracks are never merged to calculate spacing.
Sections use their hardest playable track. The overall rating uses Main-section
grooves when available, with harder fills/introductions/endings separate;
ordinary MIDI without Main sections uses all sections. Original tempo,
attacks per second, offbeat entries, triplet/swing spacing, simultaneous notes,
pitch range, and octave jumps provide context without changing the rating.
Analysis persists in IndexedDB under a versioned content checksum plus filename,
so changed files or rating rules do not reuse stale analysis. Source bytes are
read to verify checksums on a new visit, but unchanged analysis is not recomputed.
Folder handles also check file size/modification time while the chooser is open.
Storage failures are reported and fall back to session-only analysis.

Setup drawers are non-modal so Stop remains available. Close with their close
button or Escape; focus returns to the opener. Harmony also supports Escape
and outside-click dismissal. The Help guide is a modal dialog. Opening setup
does not stop playback, reset progress or request MIDI permission; existing
restrictions on actual setting changes still apply. Narrow layouts wrap
controls and preserve horizontal scrolling within the notation, not the page.

### Style mastery and rewards

Detailed mastery follows the same hierarchy used for practice:
**style → section → instrument track**. Completing the top density level through
an eligible full-pattern, normal-tempo advancement earns that instrument's
badge in that section. A section badge requires every playable instrument in
the section. Five grouped badges cover Yamaha's eight parts: **Rhythm** (1/2),
**Bass**, **Chord** (1/2), **Pad**, and **Phrase** (1/2). Each requires every
playable section/track assigned to that group; absent groups show N/A.
Yamaha CASM destination assignments take precedence over standard style
channels 9–16. Ordinary MIDI and the demo use Rhythm, Bass, and Chord based
on the existing instrument classification. Older saved catalogs retain their
completion and refresh their Yamaha assignments when the style is loaded.
Silent section/track combinations never block an award.

The style header shows completed parts over total playable parts. Mastering
every one earns the **Style Hero** reward and trophy. Returning to a previously
practiced section and instrument resumes its saved density level. Single-bar
drills, reduced speed, and a lowered BPM can improve best-score history but
cannot award detailed mastery. Manually selecting a higher density is eligible
for the same advancement and mastery credit at full-pattern, normal-tempo settings.
Loading a part or changing its section, length, or harmony shows every bar,
even if that part was previously mastered. Three qualifying full-density loops
of the current pattern are required before memory practice starts; new chords
never inherit hidden bars from an older progression. Earned levels and mastery
remain intact. The furthest hidden-bar achievement and memory awards are saved
and synced per section/instrument; they do not automatically hide a new pattern.
Single-bar drills and reduced-speed practice leave memory progression untouched.

Existing trophies remain earned. New rewards are **Off the Page** (an 80%+
pass with hidden bars), **By Heart** (an 80%+ entirely hidden pattern),
**Unforgettable** (the same at 125%), and **Part Specialist** (all sections of
one Rhythm/Bass/Chord/Pad/Phrase group). **Speed Demon** now recognizes reaching
bonus speed through memory, or an actual 140+ playback BPM score of 90%+.

Mastery data is stored locally in the browser. Scores and trophies saved by an
older version remain visible as legacy history, but are not assigned to a
specific section or instrument because that detail was not previously recorded.

For browser UI regression checks, open a fresh **dev-server** page at desktop
size, then run in its browser console:

```js
await import('/tests/ui.browser.js').then(module => module.verifyUI())
await import('/tests/ui.browser.js').then(module => module.verifyNotationLayout())
```

This checks real DOM controls, disclosure focus, hidden keys, harmony summaries,
practice eligibility, unique IDs and laptop score placement. It deliberately
changes practice settings, so use a test page rather than an active session.
The notation checks cover joined barlines, playhead alignment and red input
markers across bass, grand staff and drums at narrow and desktop widths.
The existing `test` command still runs the musical/transport regression suite.
On a disposable browser profile, `verifySavedSounds()` from the same module
checks IndexedDB save/read, version isolation, integrity and clearing. It
replaces that browser origin's starter cache; do not run it during practice.

## Import and density rules

Imports beat-based format-0/1 SMF `.mid`/`.midi` and MIDI-compatible Yamaha
`.sty`/`.prs`/`.sst`. Yamaha section markers select Main, Intro, Fill, Ending and
Break ranges. Short sections repeat to fill the requested 1–8 bars.

GM channel 10 and Yamaha percussion bank MSBs 126/127 identify drums; GM bass
programs 33–40 (one-based), or a track
name containing "bass", identify bass. Other pitched tracks are harmonic parts.
All levels are cumulative filters of source notes and the chord-change attacks
derived from randomized Yamaha harmony, not generated practice patterns.
Four cumulative levels use part-specific musical priorities:

- **Chord accompaniment (piano, guitar, organ):** Level 1 selects one source
  voice on each of the first two pulses; Level 2 adds the other voices at those
  attacks; Level 3 adds remaining on-pulse notes; Level 4 includes everything.
  Each chord shape uses that bar's actual source voices: fewer tones in one bar
  do not cause extra tones in another bar to be treated as rhythmic variations.
  Complete the early shapes before adding later attacks, and complete on-pulse
  shapes before adding offbeats. If the source has no offbeats, reserve the last
  later on-pulse attack for Level 4. If there are only early attacks, add
  consistent extra voices in stages instead, completing the first early shape
  before the second. Level 1's chosen early voices remain unchanged.
  In 4/4, Level 1 attacks on beats 1 and 2 leave beats 3 and 4 for preparation.
  Roots are preferred when present, with nearby voices preferred to register
  jumps. Without early on-pulse attacks, use the first existing early attack,
  or the first available attack if the early portion is silent. Held source
  notes keep their durations; preparation space means no new attacks.
- **Bass:** early on-pulse roots, remaining on-pulse roots, other on-pulse notes,
  then all offbeats and passing notes.
- **Drums:** kick notes, snare/cross-stick notes, on-pulse hi-hats, then all
  remaining percussion and fills.
- **Yamaha Pad parts:** one voice at each entry, a second voice, a third voice,
  then the full voicing.
- **Yamaha Phrase parts:** strong-pulse notes (first and middle pulses),
  remaining on-pulse notes, strongest-velocity offbeats in each bar, then
  the full phrase. Ordinary MIDI without part metadata uses the chord rules.

Compound meters use dotted-quarter pulses; other meters use their indicated
beat unit. Short meters leave the latter portion of the bar for preparation.
The priorities are planned across the whole exercise, not percentage quotas
per bar. Every available level adds at least one distinct playable pitch/onset,
while retaining all earlier notes. With four or more playable notes, all four
levels differ. With fewer than four, notes are introduced progressively and
higher levels repeat once the complete pattern is reached. Duplicate source
notes of the same pitch at the same onset count as one playable input.
When a normal priority would exhaust the pattern too early, notes are reserved
for later levels. Each bar's musical subset is selected independently, and
fallback additions cover all nonempty bars before extending a denser bar.
Musical stages take priority over repetition: a recurring offbeat must not
outrank an on-pulse note that belongs to an earlier stage. For drums and
single-line/voice-based parts, recurring rhythmic positions and instrument/voice
roles take priority within their stage over bar-specific variations.
Where the source permits it, early levels teach the
same groove in every active bar, reserving whole recurring gestures for the
next level instead of adding a different leftover note in each bar. Kick and
snare variants share their instrument role; pitched voices may change pitch
with the harmony. Small onset offsets within 6% of a pulse count as the same
rhythmic position for selection only; original timestamps remain unchanged.
When a recurring core exists, its unique variations are deferred to Levels 3-4;
chord accompaniment instead preserves each bar's chord shape.
Missing source notes are never
copied from another bar, and extremely sparse patterns may still need partial
gestures to preserve four distinct levels.
Within the available note budget, Levels 1-3 expose at least one, two and three
playable notes per bar respectively; equal priorities grow across bars rather
than exhausting bar 1 first. Drum fallbacks prefer on-pulse attacks. Extremely
sparse exercises still reserve notes to keep all four levels distinct.
Level 4 always retains every source note, including duplicates. These density
rules do not change the Easy / Medium / Hard source-pattern ratings.

Randomized Yamaha harmony can add
the chord-change attacks described above; density levels filter those attacks
alongside source notes. Otherwise, pitches,
onset times, durations, and velocities are preserved (durations are clipped at
section/exercise boundaries).

| Priority | Drums | Bass | Chord accompaniment |
|---|---|---|---|
| 1 | Kicks (33/35/36), on or off the beat | Early on-pulse roots | One voice at early attacks in every bar |
| 2 | Snares and side stick (31/37/38/40), on or off the beat | Remaining on-pulse roots | Other voices at those attacks |
| 3 | On-pulse hi-hats (GM 42/44/46) | Other on-pulse notes | Remaining on-pulse attacks |
| 4 | Everything else, including cymbals, toms and fills | All remaining source notes | All remaining source notes |

These categories affect training density and staff placement only. Playback
keeps each source MIDI pitch, kit program and velocity; side stick 37 is not
remapped to snare 38, and soft kick 33 is not remapped to kick 36.

In 4/4, main pulses are the four quarter-note beats. Simple meters use the
time-signature denominator's beat unit; compound 6/8, 9/8 and 12/8 use
dotted-quarter pulses for both drums and pitched parts. Onsets within 6% of a
pulse are treated as on-pulse to accommodate humanized MIDI; they are never
moved onto the grid.
Roots match by pitch class in any octave. Yamaha parts use their authored CASM
source roots when not randomized, and the generated chord roots when randomized.
For ordinary MIDI without Yamaha policies, chord roots are inferred from sounding
harmonic notes, following chord changes and sustaining the established harmony
through single-note passing tones. Where there is no multi-note harmonic voicing,
the bar's harmonic notes are used; bass-only material falls back to the first
on-beat bass pitch (or its first bass note). This is heuristic, not an authored
chord chart.

### Yamaha metadata and transposition

The parser reads trailing CASM/CSEG/Sdec blocks, associates comma-separated
section names with Ctab source-channel entries, and reads source root/chord,
destination channel, NTR, NTT, High Key, note limits and RTR from documented
offsets. Cntt overrides and Ctb2 low/middle/high pitch-range policies are also
decoded. Destination Rhythm/Bass roles inform part classification without
changing source MIDI programs or channel identities. The score footer shows
the selected part's source chord and transposition rules. Malformed CASM chunks
are rejected explicitly rather than silently discarded.

Reharmonization implements the practice rules above and the degree changes of
the melodic/harmonic/natural-minor and Dorian table families. It is not a
bit-exact implementation of Yamaha's proprietary conversion tables. SFF2 Guitar
NTR and unknown tables produce an explicit error during randomization, leaving
the previous exercise intact; their original patterns remain loadable.
RTR rules stop or retrigger notes held across bar-level chord changes. For
training, authored **Pitch Shift** and **Pitch Shift to Root** rules are treated
as **Retrigger** and **Retrigger to Root** only when the mapped pitch changes.
The original note ends at the chord boundary and a new note starts at the
mapped pitch for its remaining duration. Common tones stay tied and unchanged
chords remain sustained. This intentionally differs from Yamaha performance
playback: the new notes are playable, displayed and scored, not pitch bends.
The synth still supports isolated pitch-shift voices and routes ordinary
playback and live input to compatible channels if a channel has been borrowed.
Channel exhaustion is reported explicitly rather than detuning another track.
Chord/note
mute masks, on-bass/slash chord recognition and Yamaha XF chord meta-events are
not currently applied. No source attacks are invented for these features.

Format references:
[Yamaha PSR-8000 manual, p. 71](https://manualsdump.com/en/manuals/yamaha-psr-8000/243609/71)
describes the legacy Bass table as similar to Melody, with added on-bass chord
recognition, not as a root-only shift. The degree mapping above is the trainer's
approximation; on-bass recognition remains unsupported.
[Yamaha CASM settings](http://www.jososoft.dk/yamaha/articles/style2_2.htm),
[Ctab/Cntt format](http://www.jososoft.dk/yamaha/articles/casm_1.htm) and
[Ctb2 format](http://www.jososoft.dk/yamaha/articles/casm_2.htm).

**Practice track** lists the loaded style's playable MIDI tracks, with the source
track number and MIDI channel. There is no Full Style option. Format-0 Yamaha
files often put every part in one SMF track, so each track/channel pair is a
separate selection. Only the selected track is simplified, displayed, scored,
and muted in Record; all other tracks, including others of the same instrument
type, remain in the backing. The existing drum/bass/harmonic density progression
applies to the selected track. A track may be silent in some sections or at its
lowest layer; choose another track or section if no targets are present.

The practice BPM is fixed: embedded tempo changes are not followed. Meter is read
at the section start; exercises crossing meter changes are rejected explicitly.
Notation is **attack-focused**, rather than an exact transcription of MIDI
note-off times. Onsets are quantized to sixteenths. A trailing silent gap up to
an eighth note is absorbed when a clean plain or dotted note fills that space:
This also applies before a longer rest: a dotted eighth on beat 2 followed by
a sixteenth rest and a quarter rest becomes a quarter note, then a quarter rest.
Plain beat-aligned values are preferred over dotted notes plus tiny rests.

| Source rhythm | Simplified display |
|---|---|
| Eighth tied to sixteenth, then sixteenth rest | Quarter |
| Dotted quarter, then eighth rest | Half |
| Eighth, then eighth rest | Staccato quarter |
| Sixteenth, then sixteenth rest | Staccato eighth |

Longer gaps and leading rests remain visible; no new attack is removed or moved
to fit a longer note. A note sounding for about half or less of its displayed
length gets staccato (55% threshold for humanization). Three-quarter-length
notes get no extra mark. Automatic tenuto and inferred legato slurs are not used.
Clean dotted values remain when helpful. Off-beat sustain may use a minimal tie
to show a beat boundary, and notes sustained across barlines remain tied, without
adding a new attack or scoring target. Chords use their longest release to avoid
a rest while another chord tone is still sounding; staccato applies only when
all notes in the shape are short. Independent overlapping voices on one staff
are still simplified into attack groups. Bass-note tails stop at the next
attack in notation, so overlapping MIDI releases do not create extra chord
heads or ties into the next attack. Simultaneous source notes remain grouped.
This display-only approximation does not change the source notes.
**Scoring and playback
retain the original MIDI onset times** at every density level. The current score shows the target parts,
not every backing track. Pitched parts use a grand staff and drums use a separate
percussion staff. Bass guitar has its own bass staff, written one octave higher
than its sounding MIDI pitches. A small **8 below the bass clef** (8vb) indicates
that the part sounds one octave lower than written. This applies to bass tracks;
chord staves remain at concert pitch. Audio, target pad labels,
and MIDI scoring always use the original sounding pitches.
Accidentals follow the key signature and reset each bar; naturals are only shown
when cancelling an alteration. Dense bars wrap onto additional systems based on
VexFlow's measured engraving width rather than MIDI onset count, with reduced
padding. Exercises with two or more bars always show at least two bars per row;
an odd final row may contain one remaining bar. On narrow screens the row
scrolls horizontally rather than squeezing or switching to one-bar rows.
Correct input in Step/Record paints the matching target notehead green.
Rejected input adds a red eighth-note glyph at the played pitch and time
(including mistimed/duplicate presses). Feedback clears at each loop/re-render.

This is a **GM arrangement trainer**, not a full Yamaha arranger emulator:
Full Yamaha phrase fitting/RTR behavior and proprietary Yamaha voices (melodic banks are mapped to
GM bank 0, percussion to SoundFont bank 128), automatic accompaniment chord
recognition, continuous-controller automation and pitch-bend are not implemented.
SMPTE and asynchronous format-2 files are rejected. ±100 ms is the scoring criterion,
not a guarantee about USB/device latency; browser-reported audio output delay is
compensated and any remaining delay can be calibrated (see Timing calibration).
The scheduler polls at 5 ms; keep this tab active.

## Credits

- VexFlow 4.2.5: MIT license.
- js-synthesizer 1.11.0: BSD-3-Clause; its bundled FluidSynth: LGPL-2.1.
  Refer to the corresponding installed package notices before redistribution.
- The supplied Virtual_Musician resources informed SoundFont selection and Yamaha
  section handling. This app's parser and training logic are independently written;
  no Python implementation or model data was copied.
