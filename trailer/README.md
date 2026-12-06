# Motion-graphics video kit (template)

Copy this folder into the project's marketing folder (e.g. `<product>-marketing/short/`).

```
lib/deps.js        settings: NAME, W/H, DUR, BPM, ASSETS, BUILD, node_modules location
lib/server.js      tiny static server (mounts /build/, /assets/, /)
lib/vt-shim.js     virtual clock for capturing a LIVE web UI frame-accurately (see the fuel trailer kit)
voice.json         the script: one entry per line + Higgsfield voice/settings + caption tones + gaps
audio/voiceprobe.js  measure voices/takes (pitch, movement, pace) - pick a narrator without listening
audio/transcribe.ps1 Windows dictation of 16 kHz WAVs - relative clarity check
audio/voice.js     download takes, tighten silences (-60 dB gate), tempo, durations -> build/voice
audio/align.ps1    forced alignment (Windows speech, exact-sentence grammar) -> build/voice/align.json
audio/plan.js      the edit: scenes on the eighth-note grid, word times, caption groups -> build/story.json
comp/              index.html + comp.js: window.__render(t), a pure function of time
render.js          stills | sheet [n] [times...] | video -> build/
audio/synth.js     70 synthesized instruments/effects + mixing tools (no samples)
audio/score.js     starter arrangement + voice chain + ducking + K-weighted check -> build/audio
mux.js             -14 LUFS two-pass loudnorm, mux, no-voice version, voiceover, cover -> out/
tools/sheet.js     contact sheet of any images (pick assets)
```

## Run

```
npm i puppeteer-core ffmpeg-static          # or set NODE_DEPS to an existing node_modules
# 1. write voice.json lines; generate one Higgsfield take per line (seed_audio, batches of 4), fill job/url
node audio/voice.js
powershell -ExecutionPolicy Bypass -File audio/align.ps1
node audio/plan.js                           # fails loudly if the voice runs past DUR - 0.2 s
# 2. build comp/ scene by scene; review often:
node render.js sheet 24                      # then Read build/stills/sheet.png
node render.js sheet 12 0 3.2 8.9            # exact moments
# 3. sound + final
node audio/score.js
node render.js video
node mux.js
```

Worked examples: `S:\Radiant World Enhanced\BUCKY-SCRIPTS-UI-UX-DEPARTMENT\bucky-rbi-marketing\short\` (30 s explainer,
the source of this kit), `bucky-housing-marketing\short\` (15 s), `bucky-fuel-marketing\video\` (45 s trailer, live capture).
