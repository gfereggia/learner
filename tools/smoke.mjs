import { readFileSync } from 'node:fs'
import { createEngine, currentExercise } from '../web/engine.js'

const engine = await createEngine(readFileSync(new URL('../web/learner.wasm', import.meta.url)))
let progress = engine.newProgress()
const map = engine.outline({ progress, today: 100 })
console.log('units', map.units.length, 'first', map.units[0].lessons[0].state, 'second', map.units[0].lessons[1].state)
let session = engine.start({ progress, lesson: '1.1', seed: 42 })
const kinds = session.queue.map((e) => Object.keys(e)[0])
console.log('exercises', kinds.join(','))
const wrong = engine.answer({ session, input: 'nonsense' })
console.log('wrong ->', wrong.verdict, 'hearts', wrong.session.hearts, 'solution', wrong.solution)
session = wrong.session
const rightInput = (e) => {
  if (e.kind === 'Choose') return String(e.answer + 1)
  if (e.kind === 'Pairs') return e.answer.map((i) => 'abcdefgh'[i]).join('')
  return e.accepted[0]
}
while (currentExercise(session)) {
  const r = engine.answer({ session, input: rightInput(currentExercise(session)) })
  if (r.verdict === 'wrong') throw new Error('unexpected wrong: ' + JSON.stringify(currentExercise(session)))
  session = r.session
}
const fin = engine.finish({ progress, session, today: 100 })
console.log('gained', fin.gained, 'xp', fin.progress.xp, 'streak', fin.progress.streak, 'weak', fin.progress.weak)
progress = fin.progress
console.log('next lesson', engine.outline({ progress, today: 100 }).units[0].lessons[1].state)
try { engine.start({ progress, lesson: '6.2', seed: 1 }) } catch (e) { console.log('locked ->', e.message) }
