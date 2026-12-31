# Learner · Latin

Learn Latin in short daily lessons, from first words to the perfect tense: grammar tips, then pick meanings, match pairs, fill in the right grammatical form, type translations and build sentences from a word bank. You get three hearts per lesson, XP, a daily goal, a day streak, and spaced review that brings each word back after 1, 2, 4, 8, 16 and 32 days (missed words come back first). No audio. Learner installs as a PWA and works offline, and progress stays on the device (`localStorage`).

The game logic is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. A small JavaScript front end draws the screens.

## Layout

| Path | What |
|---|---|
| `course.blood` | Course model and units 1-6 (first words and phrases); `course()` joins all 18 units, 36 lessons |
| `grade.blood` | Answer checking: case, punctuation and macrons ignored, one typo forgiven in long words, English articles optional |
| `exercise.blood` | Exercise types and how a lesson's exercises are generated |
| `game.blood` | Hearts, retries, XP, daily goal, streaks, unlocking, spaced review (1-2-4-8-16-32 days) |
| `units_*.blood` | Units 7-18 (Stage A grammar): tips, words, drills and sentences |
| `api.blood` | The WebAssembly exports (`lr_*`): JSON in, JSON out |
| `web/` | The PWA: `index.html`, `app.js` (UI), `engine.js` (wasm bridge), `sw.js` (offline cache), manifest, icons |
| `tools/build.sh` | Runs the Blood tests (including a property test over random play), builds `web/learner.wasm` and assembles `dist/` |
| `.github/workflows/pages.yml` | Builds and deploys `dist/` to GitHub Pages on every push to `main` |

## Develop

Needs Blood 0.0.28 (`curl -fsSL https://blood-lang.org/install.sh | sh`), Clang 16+ and `wasm-ld`. All tests are Blood tests.

```sh
blood test                 # engine tests
blood test -k "random play" --seeds 300   # property test: random lessons, random right/wrong answers
tools/build.sh             # test + build wasm + assemble dist/
cd dist && python3 -m http.server 5180   # open http://localhost:5180
```

On macOS 14 (below Blood's supported macOS 15), point Blood at Homebrew Clang and a `wasm-ld` through `BLOOD_CC` and `BLOOD_WASM_LD`, for example Zig's `zig wasm-ld`.

## Add content

Add words with `w("latin", "meaning|other meaning")`, sentences with `s("Latin.|Other word order.", "translation|other translation")` and grammar drills with `d("Puella ___ portat.", "the letter", "epistulam|epistula|epistulae")` (first form right) in `course.blood` or a `units_*.blood` file. Grammar lessons use `grammar(id, title, tip, words, drills, sentences)`; lines of a tip that start with `|` render as a table. The first entry is the one shown to the learner, and the rest are also accepted as answers. `blood test` checks that every lesson has at least 6 words and 3 sentences, that Latin words and shown meanings are unique, that drills are well formed, and that every lesson can be played through.
