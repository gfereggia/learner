# Learner

Learn Latin, Japanese or English in short daily lessons. Pick a language on the start screen; each keeps its own progress. Latin goes from first words to the perfect tense, Japanese from hiragana to first grammar, and English, taught from Spanish, from first words to conditions and the passive. Lessons have grammar tips, then pick meanings, match pairs, fill in the right grammatical form, type translations and build sentences from a word bank. You get three hearts per lesson, XP, a daily goal, a day streak, and spaced review that brings each word back after 1, 2, 4, 8, 16 and 32 days (missed words come back first). No audio. Learner installs as a PWA and works offline, and progress stays on the device (`localStorage`).

The game logic is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. A small JavaScript front end draws the screens.

## Layout

| Path | What |
|---|---|
| `course.blood` | Course model and Latin units 1-6 (first words and phrases); `course(lang)` gives a language's units (Latin: 18 main units, 36 lessons), advanced units last |
| `japanese.blood` | The Japanese course (10 main units, 20 lessons, kana only), kana to rōmaji, and grading of Japanese answers |
| `english.blood` | The English course (18 main units, 36 lessons, in `english_01_09.blood` and `english_10_18.blood`), and grading of English and Spanish answers |
| `grade.blood` | Answer checking: case, punctuation, macrons and accents ignored, one typo forgiven in long words, English articles optional |
| `exercise.blood` | Exercise types and how a lesson's exercises are generated |
| `game.blood` | Hearts, retries, XP, daily goal, streaks, unlocking, spaced review (1-2-4-8-16-32 days) |
| `units_*.blood` | Latin units 7-18 (Stage A grammar): tips, words, drills and sentences |
| `advanced.blood` | Advanced units and the short texts for every language |
| `challenge.blood` | Unit exams, challenges and story questions |
| `api.blood` | The WebAssembly exports (`lr_*`): JSON in, JSON out |
| `web/` | The PWA: `index.html`, `app.js` (UI), `text.js` (its wording in English and Spanish), `engine.js` (wasm bridge), `sw.js` (offline cache), manifest, icons |
| `tools/build.sh` | Runs the Blood tests (including a property test over random play), builds `web/learner.wasm` and assembles `dist/` |
| `.github/workflows/pages.yml` | Builds and deploys `dist/` to GitHub Pages on every push to `main` |

## Jumping ahead and the advanced page

- A lesson opens when the one before it is done. Every unit also has an exam over all its lessons, which can be taken at any time: passing it completes that unit and opens the next one, and its unseen words come up in practice the day after. Units skipped on the way stay unfinished.
- Tapping anything locked says what opens it.
- The Advanced tab has challenges (type everything, one heart, against the clock) drawn from finished lessons, short texts with questions, and the units after the main course.
- Phones that support web vibration (Android) buzz once, briefly, for a right answer and twice for a wrong one. iPhones do not offer it to web apps.

## Interface language

The 🌐 button on the start screen and on each course page switches the interface between English and Spanish. Until it is used, each course shows the interface in the language it is taught from (`base` in `COURSES`), and the start screen is in English. Meanings, tips and story questions belong to the course and do not change. The engine sends bare words and sentences; all wording around them lives in `web/text.js`, where both languages need the same keys.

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

In `japanese.blood`, write kana with a space between words and particles; rōmaji is worked out from the kana. Japanese answers count in kana or rōmaji with any long vowel spelling, and typos are not forgiven. In the English course (`english_*.blood`) the `en` side of a word or sentence holds Spanish. English answers need their articles and exact spelling, but contractions and long forms are equal. Spanish answers may drop accents, articles and the subject, and may use vos. To add a language, give it a units function and a case in `main_units()` and `advanced_units()` (`course.blood`), stories in `stories()` (`advanced.blood`), a place in `languages()` so the tests cover it, a rule in `grade_in()` if it needs its own (`exercise.blood`), an entry in `COURSES` (`web/app.js`), and its name and hints in `web/text.js`.

Add words with `w("latin", "meaning|other meaning")`, sentences with `s("Latin.|Other word order.", "translation|other translation")` and grammar drills with `d("Puella ___ portat.", "the letter", "epistulam|epistula|epistulae")` (first form right) in `course.blood` or a `units_*.blood` file. Grammar lessons use `grammar(id, title, tip, words, drills, sentences)`; lines of a tip that start with `|` render as a table. The first entry is the one shown to the learner, and the rest are also accepted as answers. `blood test` checks that every lesson has at least 6 words and 3 sentences, that Latin words and shown meanings are unique, that drills are well formed, and that every lesson can be played through.
