# Learner · Latin

Learn Latin in short daily lessons: pick meanings, match pairs, type translations and build sentences from a word bank. You get three hearts per lesson, XP, a daily goal, a day streak, and a review round for the words you missed. No audio. Learner installs as a PWA and works offline, and progress stays on the device (`localStorage`).

The game logic is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. A small JavaScript front end draws the screens.

## Layout

| Path | What |
|---|---|
| `course.blood` | The course: 6 units, 12 lessons, words and sentences with accepted translations |
| `grade.blood` | Answer checking: case, punctuation and macrons ignored, one typo forgiven in long words, English articles optional |
| `exercise.blood` | Exercise types and how a lesson's exercises are generated |
| `game.blood` | Hearts, retries, XP, daily goal, streaks, unlocking and review |
| `api.blood` | The WebAssembly exports (`lr_*`): JSON in, JSON out |
| `web/` | The PWA: `index.html`, `app.js` (UI), `engine.js` (wasm bridge), `sw.js` (offline cache), manifest, icons |
| `tools/build.sh` | Tests the engine, builds `web/learner.wasm`, smoke-tests it from Node and assembles `dist/` |
| `.github/workflows/pages.yml` | Builds and deploys `dist/` to GitHub Pages on every push to `main` |

## Develop

Needs Blood 0.0.28 (`curl -fsSL https://blood-lang.org/install.sh | sh`), Clang 16+, `wasm-ld` and Node 22.

```sh
blood test                 # engine tests
tools/build.sh             # test + build wasm + assemble dist/
cd dist && python3 -m http.server 5180   # open http://localhost:5180
```

On macOS 14 (below Blood's supported macOS 15), point Blood at Homebrew Clang and a `wasm-ld` through `BLOOD_CC` and `BLOOD_WASM_LD`, for example Zig's `zig wasm-ld`.

## Add content

Add words with `w("latin", "meaning|other meaning")` and sentences with `s("Latin.|Other word order.", "translation|other translation")` in `course.blood`. The first entry is the one shown to the learner, and the rest are also accepted as answers. `blood test` checks that every lesson has at least 6 words and 3 sentences.
