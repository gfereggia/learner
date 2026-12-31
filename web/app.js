import { createEngine, currentExercise } from './engine.js'

/** The courses on offer; `lang` names the course in the engine and `storageKey` holds its progress. */
const COURSES = [
  {
    lang: 'la',
    name: 'Latin',
    native: 'Lingua Latīna',
    badge: 'Aa',
    about: 'From first words to the perfect tense',
    storageKey: 'learner.progress.v1',
    praise: ['Bene!', 'Optime!', 'Rectē!', 'Euge!'],
    goalReached: 'Optime!',
    passed: 'Bene fēcistī — well done!',
    seal: '🏛️',
    typingHint: 'Macrons (ā, ē, ī…) are optional.',
  },
  {
    lang: 'ja',
    name: 'Japanese',
    native: 'にほんご',
    badge: 'あ',
    about: 'Hiragana, everyday phrases and first grammar',
    storageKey: 'learner.progress.ja.v1',
    praise: ['いいね！', 'すごい！', 'やった！', 'せいかい！'],
    goalReached: 'やった！',
    passed: 'よく できました — well done!',
    seal: '🌸',
    typingHint: 'Type kana or rōmaji: neko and ねこ both work.',
  },
]
/** Two kana in a row: table cells with a single sign already spell out its reading. */
const KANA_WORD = /[\u3041-\u3094\u30a1-\u30f4\u30fc]{2}/
const KANA = /([\u3041-\u3094\u30a1-\u30f4\u30fc]+)/
const LETTERS = 'abcdefgh'
const KIND_LABELS = {
  Choose: 'Pick the meaning',
  Pairs: 'Match the pairs',
  Build: 'Build the sentence',
  Read: 'Read and answer',
}

/** Vibration patterns in ms, on, off, on: a short tap for right, two long buzzes for wrong. */
const VIBRATIONS = { right: [35], typo: [35], wrong: [120, 70, 120] }

/** Set once the learner has closed the note on how to move ahead. */
const HINT_KEY = 'learner.hint.v1'

const app = document.getElementById('app')

/** @type {{ engine: any, course: any, progress: any, session: any, reply: any, input: string, pairs: any, built: number[], result: any, tab: string, maxHearts: number, deadline: number, timer: number, outline: any, scroll: number }} */
const state = {
  engine: null,
  course: null,
  progress: null,
  session: null,
  reply: null,
  input: '',
  pairs: null,
  built: [],
  result: null,
  tab: 'lessons',
  maxHearts: 3,
  deadline: 0,
  timer: 0,
  outline: null,
  scroll: 0,
}

/**
 * Build an element: `h('button', { class: 'x', onclick }, 'text', child)`.
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...any} children
 */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) {
      el.addEventListener(key.slice(2), value)
    } else if (value === true) {
      el.setAttribute(key, '')
    } else if (value !== false && value != null) {
      el.setAttribute(key, value)
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child != null && child !== false) {
      el.append(child instanceof Node ? child : document.createTextNode(String(child)))
    }
  }
  return el
}

/** Local calendar day number, so streaks follow the learner's own midnight. */
function today() {
  const now = new Date()
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000)
}

const readings = new Map()

/** Text with the rōmaji shown above each kana word; other text is returned as is. */
function withReadings(text) {
  return text.split(KANA).map((part) => {
    if (!KANA.test(part)) {
      return part
    }
    if (!readings.has(part)) {
      readings.set(part, state.engine.romaji({ word: part }))
    }
    return h('ruby', { lang: 'ja' }, part, h('rt', {}, readings.get(part)))
  })
}

/** A drill on reading a sign ("___ reads “ka”"): showing rōmaji would give the answer away. */
function isReadingDrill(ex) {
  return state.course.lang === 'ja' && ex.kind === 'Fill' && !KANA.test(ex.sentence)
}

function loadProgress(course) {
  const saved = localStorage.getItem(course.storageKey)
  if (saved) {
    try {
      return { ...state.engine.newProgress(), ...JSON.parse(saved) }
    } catch {
      localStorage.removeItem(course.storageKey)
    }
  }
  return state.engine.newProgress()
}

function saveProgress() {
  localStorage.setItem(state.course.storageKey, JSON.stringify(state.progress))
}

function show(...nodes) {
  app.replaceChildren(...nodes.flat(Infinity).filter((node) => node != null && node !== false))
  window.scrollTo(0, 0)
}

/**
 * Ask in a dialog over the page; resolves to the chosen action's `value`, or null when dismissed.
 * @param {{ title: string, body: any[], actions: { label: string, value: string | null, primary?: boolean }[] }} options
 */
function ask({ title, body, actions }) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': 'sheet-title' },
      h('h2', { id: 'sheet-title' }, title),
      body.map((line) => h('p', {}, line)),
      actions.map((action) => h('button', {
        class: action.primary ? 'primary' : 'secondary',
        autofocus: !!action.primary,
        onclick: () => {
          dialog.returnValue = action.value ?? ''
          dialog.close()
        },
      }, action.label)))
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) {
        dialog.close()
      }
    })
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(dialog.returnValue || null)
    })
    document.body.append(dialog)
    dialog.showModal()
  })
}

function progressBar(fraction) {
  return h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(fraction * 100) },
    h('span', { style: `width:${Math.min(100, fraction * 100)}%` }))
}

function openCourse(course) {
  state.course = course
  state.tab = 'lessons'
  state.scroll = 0
  state.progress = loadProgress(course)
  renderHome()
}

/** One language on the start screen, with lessons done, streak, XP and words due. */
function courseCard(course) {
  const outline = state.engine.outline({ lang: course.lang, progress: loadProgress(course), today: today() })
  const lessons = outline.units.flatMap((unit) => unit.lessons)
  const done = lessons.filter((lesson) => lesson.state === 'done').length
  return h('button', { class: 'course', onclick: () => openCourse(course) },
    h('span', { class: 'course-head' },
      h('span', { class: 'badge', lang: course.lang, 'aria-hidden': 'true' }, course.badge),
      h('span', { class: 'info' },
        h('strong', {}, course.name),
        h('span', { lang: course.lang }, course.native))),
    h('span', { class: 'about' }, course.about),
    progressBar(done / lessons.length),
    h('span', { class: 'course-stats' },
      h('span', {}, `${done} / ${lessons.length} lessons`),
      h('span', {}, `🔥 ${outline.streak} · ★ ${outline.xp}`)),
    outline.practice > 0 ? h('span', { class: 'due' }, `${outline.practice} to practice`) : null)
}

/** The start screen: pick a language, with the standing in each. */
function renderHub() {
  state.course = null
  state.progress = null
  document.title = 'Learner'
  show(
    h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('img', { src: 'icons/icon.svg', alt: '' }), h('h1', {}, 'Learner'))),
    h('h2', { class: 'hub-title' }, 'What would you like to learn?'),
    h('div', { class: 'courses' }, COURSES.map(courseCard)),
    h('footer', { class: 'footer' }, 'Learner keeps your progress on this device. Lesson logic runs in WebAssembly, written in Blood.'),
  )
}

/** A tappable row on the course page: `state` is locked, open or done, `medal` shows while it is open. A locked row explains itself. */
function playRow({ state: standing, medal, label, title, about, aboutLang, onclick, explain }) {
  const medals = { done: '✓', locked: '🔒' }
  return h('button', {
    class: `lesson ${standing}`,
    'aria-label': `${label} (${standing})`,
    onclick: standing === 'locked' ? explain : onclick,
  },
  h('span', { class: 'medal' }, medals[standing] ?? medal),
  h('span', { class: 'info' }, h('strong', {}, title), h('span', { lang: aboutLang }, about)))
}

/** The open lesson closest before lesson `id`, or the first open one: what to do next to get there. */
function nextLesson(id) {
  let next = null
  for (const unit of state.outline.units) {
    for (const lesson of unit.lessons) {
      if (lesson.id === id) {
        return next
      }
      if (lesson.state === 'open' && (id || !next)) {
        next = lesson
      }
    }
  }
  return next
}

/** Say why something is locked and offer the ways to open it: the next lesson or a unit's exam. */
async function explainLock({ title, reason, next, unit }) {
  const actions = []
  if (unit) {
    actions.push({ label: `Take the unit ${unit} exam`, value: 'exam', primary: true })
  }
  if (next) {
    actions.push({ label: `Go to lesson ${next.id}`, value: 'lesson', primary: !unit })
  }
  const choice = await ask({ title: `🔒 ${title}`, body: reason, actions: [...actions, { label: 'Close', value: null }] })
  if (choice === 'exam') {
    offerExam(unit)
  }
  if (choice === 'lesson') {
    startLesson(next.id, next)
  }
}

function explainLesson(lesson, unit) {
  const next = nextLesson(lesson.id)
  explainLock({
    title: lesson.title,
    reason: [
      `Lessons open one after another. Your next one on the way here is lesson ${next.id}, “${next.title}”.`,
      `Know this already? Pass the unit ${unit} exam and skip its lessons.`,
    ],
    next,
    unit,
  })
}

function explainStory(story) {
  const unit = Number(story.needs.split('.')[0])
  explainLock({
    title: 'This text is locked',
    reason: [`It uses words up to lesson ${story.needs}, so it opens when that lesson is done.`, `The quick way is the unit ${unit} exam.`],
    unit,
  })
}

function explainChallenge(challenge) {
  explainLock({
    title: challenge.title,
    reason: ['Challenges are built from lessons you have finished. Finish any two lessons, or pass one unit exam, to open them.'],
    next: nextLesson(),
  })
}

/** Say what a unit's exam is before starting it. */
async function offerExam(number) {
  const unit = state.outline.units[number - 1]
  const choice = await ask({
    title: `Unit ${number} exam`,
    body: [
      `Covers: ${unit.lessons.map((lesson) => lesson.title).join(' · ')}.`,
      'You have three hearts, and most answers are typed. Pass and the whole unit counts as done and the next one opens.',
      'If you fail you lose nothing, and you can try again as often as you like.',
    ],
    actions: [{ label: 'Start the exam', value: 'start', primary: true }, { label: 'Not now', value: null }],
  })
  if (choice) {
    startLesson(`test:${number}`)
  }
}

/** How to move ahead, shown until the learner closes it. */
function howItWorks() {
  if (localStorage.getItem(HINT_KEY)) {
    return null
  }
  const note = h('section', { class: 'how' },
    h('strong', {}, 'How to move ahead'),
    h('ul', {},
      h('li', {}, 'Each lesson you finish opens the next one.'),
      h('li', {}, 'To skip a unit, pass its exam. You can take any unit\u2019s exam at any time.'),
      h('li', {}, 'Tap anything with a 🔒 to see what opens it.')),
    h('button', {
      class: 'how-close',
      onclick: () => {
        localStorage.setItem(HINT_KEY, '1')
        note.remove()
      },
    }, 'Got it'))
  return note
}

/** A unit with its lessons and, until it is finished, the exam that completes it at once. */
function unitSection(unit, u) {
  const [native, english] = unit.title.split(' · ')
  return h('section', { class: 'unit' },
    h('header', { class: 'unit-head' }, h('small', {}, `Unit ${u + 1} · ${english ?? ''}`), h('h2', {}, withReadings(native))),
    h('div', { class: 'lessons' },
      unit.lessons.map((lesson) => playRow({
        state: lesson.state,
        medal: lesson.id,
        label: `Lesson ${lesson.id}: ${lesson.title}`,
        title: lesson.title,
        about: lesson.words.join(' · '),
        aboutLang: state.course.lang,
        onclick: () => startLesson(lesson.id, lesson),
        explain: () => explainLesson(lesson, u + 1),
      })),
      unit.exam === 'open'
        ? h('button', { class: 'exam', onclick: () => offerExam(u + 1) },
          h('span', {}, h('strong', {}, `Unit ${u + 1} exam`), h('span', {}, 'Know this already? Pass it to skip these lessons')),
          h('span', { 'aria-hidden': 'true' }, '⏭'))
        : null))
}

/** The advanced page: challenges, texts to read, then the units after the main course. */
function advancedSections(outline, units) {
  const icons = { 'challenge:typing': '✎', 'challenge:heart': '♥', 'challenge:timed': '⏱' }
  return [
    h('section', { class: 'unit' },
      h('header', { class: 'unit-head' }, h('small', {}, 'Built from what you have learned'), h('h2', {}, 'Challenges')),
      h('div', { class: 'lessons' }, outline.challenges.map((challenge) => playRow({
        state: challenge.state,
        medal: icons[challenge.id],
        label: `Challenge: ${challenge.title}`,
        title: challenge.title,
        about: challenge.state === 'locked' ? 'Finish any two lessons to open' : challenge.about,
        onclick: () => startLesson(challenge.id),
        explain: () => explainChallenge(challenge),
      })))),
    h('section', { class: 'unit' },
      h('header', { class: 'unit-head' }, h('small', {}, 'Short texts with questions'), h('h2', {}, 'Reading')),
      h('div', { class: 'lessons' }, outline.stories.map((story, i) => playRow({
        state: story.state,
        medal: i + 1,
        label: `Text: ${story.title}`,
        title: withReadings(story.title),
        about: story.state === 'locked' ? story.about : 'Read and answer',
        onclick: () => startLesson(story.id),
        explain: () => explainStory(story),
      })))),
    h('div', { class: 'advanced-note' },
      h('h2', {}, 'Advanced units'),
      h('p', {}, 'These open after the last unit in Lessons. In a hurry? Pass any of their exams to skip straight in.')),
    units,
  ]
}

function renderHome() {
  stopTimer()
  document.title = `Learner · ${state.course.name}`
  const outline = state.engine.outline({ lang: state.course.lang, progress: state.progress, today: today() })
  state.outline = outline
  const goalFraction = outline.xp_today / outline.goal
  const goalText = outline.xp_today >= outline.goal ? `Goal reached. ${state.course.goalReached}` : `${outline.xp_today} / ${outline.goal} XP`

  const units = outline.units.map(unitSection)
  const main = units.filter((_, u) => !outline.units[u].advanced)
  const advanced = units.filter((_, u) => outline.units[u].advanced)
  const tab = (id, label) => h('button', {
    class: `tab${state.tab === id ? ' selected' : ''}`,
    role: 'tab',
    'aria-selected': String(state.tab === id),
    onclick: () => {
      state.tab = id
      state.scroll = 0
      renderHome()
    },
  }, label)

  show(
    h('header', { class: 'top' },
      h('button', { class: 'brand', 'aria-label': `${state.course.name}. Change language`, onclick: renderHub },
        h('span', { class: 'back', 'aria-hidden': 'true' }, '‹'),
        h('h1', {}, state.course.name)),
      h('div', { class: 'stats' },
        h('span', { class: 'stat', title: `Day streak (best ${outline.best_streak})` }, '🔥 ', outline.streak),
        h('span', { class: 'stat', title: 'Total XP' }, '★ ', outline.xp))),
    h('section', { class: 'goal' },
      h('div', { class: 'goal-head' }, h('strong', {}, 'Daily goal'), h('span', {}, goalText)),
      progressBar(goalFraction)),
    outline.practice > 0
      ? h('button', { class: 'review', onclick: () => startLesson('review') },
        h('span', {}, `Practice ${outline.practice} word${outline.practice === 1 ? '' : 's'}`), h('span', {}, '→'))
      : null,
    h('div', { class: 'tabs', role: 'tablist' }, tab('lessons', 'Lessons'), tab('advanced', 'Advanced')),
    howItWorks(),
    state.tab === 'advanced' ? advancedSections(outline, advanced) : main,
    h('footer', { class: 'footer' }, 'Learner keeps your progress on this device. Lesson logic runs in WebAssembly, written in Blood.'),
  )
  window.scrollTo(0, state.scroll)
}

/**
 * Start lesson `id`; a lesson with a grammar tip shows it first.
 * @param {string} id
 * @param {{ title: string, tip: string }} [card]
 */
function startLesson(id, card) {
  if (document.querySelector('.tabs')) {
    state.scroll = window.scrollY
  }
  const seed = Math.floor(Math.random() * 2 ** 31)
  try {
    state.session = state.engine.start({ lang: state.course.lang, progress: state.progress, lesson: id, seed, today: today() })
  } catch (error) {
    ask({ title: 'Not available yet', body: [`This can't be started now (${error.message}).`], actions: [{ label: 'Close', value: null, primary: true }] })
    return
  }
  state.maxHearts = state.session.hearts
  if (state.session.seconds) {
    startTimer(state.session.seconds * 1000)
  }
  if (card?.tip) {
    renderTip(card)
    return
  }
  nextExercise()
}

/** Start the countdown of a timed round; at zero the round ends where it stands. */
function startTimer(ms) {
  state.deadline = Date.now() + ms
  state.timer = setInterval(() => {
    const clock = document.getElementById('clock')
    if (clock) {
      clock.textContent = clockText()
    }
    if (Date.now() >= state.deadline) {
      state.session = state.reply?.session ?? state.session
      finishLesson()
    }
  }, 250)
}

function stopTimer() {
  clearInterval(state.timer)
  state.timer = 0
}

function clockText() {
  return `⏱ ${Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000))}`
}

/** Tip text: plain lines become paragraphs, lines starting with `|` become table rows. */
function tipBody(tip) {
  const blocks = []
  let rows = null
  for (const raw of tip.split('\n')) {
    const line = raw.trim()
    if (!line) {
      continue
    }
    if (line.startsWith('|')) {
      if (!rows) {
        rows = h('tbody')
        blocks.push(h('table', { class: 'tip-table' }, rows))
      }
      const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
      rows.append(h('tr', {}, cells.map((cell) => h('td', {}, KANA_WORD.test(cell) ? withReadings(cell) : cell))))
    } else {
      rows = null
      blocks.push(h('p', {}, withReadings(line)))
    }
  }
  return blocks
}

function renderTip(card) {
  show(
    h('header', { class: 'lesson-top' },
      h('button', { class: 'close', 'aria-label': 'Leave lesson', onclick: () => { state.session = null; renderHome() } }, '✕'),
      h('span', { class: 'kind' }, `Lesson ${card.id}`)),
    h('section', { class: 'tip' },
      h('div', { class: 'kind' }, 'Grammar tip'),
      h('h2', { class: 'prompt' }, card.title),
      tipBody(card.tip)),
    h('footer', { class: 'dock' }, h('button', { class: 'primary', id: 'continue', onclick: nextExercise }, 'Start lesson')),
  )
  document.getElementById('continue')?.focus()
}

function nextExercise() {
  state.reply = null
  state.input = ''
  state.pairs = null
  state.built = []
  renderLesson()
}

/** Confirm before leaving; the clock of a timed round stands still meanwhile. */
async function quitLesson() {
  const left = state.deadline - Date.now()
  stopTimer()
  const choice = await ask({
    title: 'Leave now?',
    body: ['Your answers in this round will be lost. The progress you already had is safe.'],
    actions: [{ label: 'Keep going', value: null, primary: true }, { label: 'Leave', value: 'leave' }],
  })
  if (choice) {
    state.session = null
    renderHome()
  } else if (state.session.seconds) {
    startTimer(left)
  }
}

function hearts(n) {
  return '♥'.repeat(n) + '♡'.repeat(Math.max(0, state.maxHearts - n))
}

function setInput(value) {
  state.input = value
  const check = document.getElementById('check')
  if (check) {
    check.disabled = value.trim() === ''
  }
}

/** Select option `n`; against the clock the tap is the answer. */
function choose(n) {
  setInput(String(n))
  if (state.session.seconds) {
    checkAnswer()
    return
  }
  renderLesson()
}

function choiceView(ex) {
  return h('div', { class: 'options', role: 'radiogroup' }, ex.options.map((option, i) =>
    h('button', {
      class: `option${state.input === String(i + 1) ? ' selected' : ''}`,
      role: 'radio',
      'aria-checked': state.input === String(i + 1),
      disabled: !!state.reply,
      onclick: () => choose(i + 1),
    }, h('span', { class: 'num' }, i + 1), isReadingDrill(ex) ? option : withReadings(option))))
}

function writeView(ex) {
  const area = h('textarea', {
    class: 'answer-input',
    id: 'answer',
    rows: 3,
    autocapitalize: 'off',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: ex.lang === 'en' ? 'Type it in English' : `Type it in ${state.course.name}`,
    disabled: !!state.reply,
    oninput: (event) => setInput(event.target.value),
    onkeydown: (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        document.getElementById('check')?.click()
      }
    },
  })
  area.value = state.input
  queueMicrotask(() => {
    if (!state.reply) {
      area.focus()
    }
  })
  return [area, ex.lang === 'en' ? null : h('p', { class: 'hint' }, state.course.typingHint)]
}

function pairsView(ex) {
  if (!state.pairs) {
    state.pairs = { selected: null, match: new Array(ex.left.length).fill(null) }
  }
  const p = state.pairs
  const updateInput = () => {
    const complete = p.match.every((m) => m !== null)
    setInput(complete ? p.match.map((m) => LETTERS[m]).join('') : '')
    renderLesson()
  }
  const left = ex.left.map((word, i) => {
    const matched = p.match[i] !== null
    return h('button', {
      class: `pair latin${p.selected === i ? ' selected' : ''}${matched ? ' matched' : ''}`,
      disabled: !!state.reply,
      onclick: () => {
        if (matched) {
          p.match[i] = null
          p.selected = i
        } else {
          p.selected = i
        }
        updateInput()
      },
    }, h('span', {}, withReadings(word)), matched ? h('span', { class: 'tag' }, ex.right[p.match[i]]) : null)
  })
  const right = ex.right.map((meaning, j) => {
    const owner = p.match.indexOf(j)
    return h('button', {
      class: `pair${owner >= 0 ? ' matched' : ''}`,
      disabled: !!state.reply || owner >= 0,
      onclick: () => {
        if (p.selected === null) {
          return
        }
        p.match[p.selected] = j
        p.selected = p.match.findIndex((m) => m === null)
        if (p.selected < 0) {
          p.selected = null
        }
        updateInput()
      },
    }, meaning)
  })
  if (p.selected === null && p.match.every((m) => m === null)) {
    p.selected = 0
    left[0].classList.add('selected')
  }
  return [h('div', { class: 'pairs' }, left.flatMap((cell, i) => [cell, right[i]])),
    h('p', { class: 'hint' }, 'Tap a word on the left, then its meaning. Tap a matched word to undo.')]
}

function buildView(ex) {
  const refresh = () => {
    setInput(state.built.map((i) => i + 1).join(' '))
    renderLesson()
  }
  const built = h('div', { class: 'built', 'aria-label': 'Your sentence' }, state.built.map((i, at) =>
    h('button', {
      class: 'chip',
      disabled: !!state.reply,
      onclick: () => {
        state.built.splice(at, 1)
        refresh()
      },
    }, withReadings(ex.bank[i]))))
  const bank = h('div', { class: 'bank' }, ex.bank.map((word, i) =>
    h('button', {
      class: `chip${state.built.includes(i) ? ' used' : ''}`,
      disabled: !!state.reply || state.built.includes(i),
      onclick: () => {
        state.built.push(i)
        refresh()
      },
    }, withReadings(word))))
  return [built, bank]
}

function exerciseView(ex) {
  if (ex.kind === 'Choose' || ex.kind === 'Read') {
    return choiceView(ex)
  }
  if (ex.kind === 'Fill') {
    return ex.typed ? writeView(ex) : choiceView(ex)
  }
  if (ex.kind === 'Pairs') {
    return pairsView(ex)
  }
  if (ex.kind === 'Build') {
    return buildView(ex)
  }
  return writeView(ex)
}

/** The text a question is about, with notes on its new words. */
function storyView(ex) {
  const lines = (text) => text.trim().split(/\s*\n\s*/)
  return h('div', { class: 'story' },
    lines(ex.text).map((line) => h('p', { lang: state.course.lang }, withReadings(line))),
    ex.gloss ? h('ul', { class: 'notes' }, lines(ex.gloss).map((note) => h('li', {}, withReadings(note)))) : null)
}

function promptOf(ex) {
  if (ex.kind === 'Pairs') {
    return `Match each ${state.course.name} word with its meaning.`
  }
  if (ex.kind === 'Fill') {
    const [before, after] = ex.sentence.split('___')
    return [withReadings(before), h('span', { class: 'gap' }, '\u00a0?\u00a0'), withReadings(after), h('small', { class: 'gap-hint' }, ex.hint)]
  }
  if (ex.kind === 'Read') {
    return ex.question
  }
  return withReadings(ex.prompt)
}

function kindLabel(ex) {
  if (ex.kind === 'Write') {
    return ex.lang === 'en' ? 'Translate' : `Write in ${state.course.name}`
  }
  if (ex.kind === 'Fill') {
    return ex.typed ? 'Type the missing word' : 'Choose the right form'
  }
  return KIND_LABELS[ex.kind]
}

function feedbackView() {
  const r = state.reply
  const solution = isReadingDrill(currentExercise(state.session)) ? r.solution : withReadings(r.solution)
  if (r.verdict === 'right') {
    return h('div', { class: 'feedback' }, h('strong', {}, withReadings(pick(state.course.praise))))
  }
  if (r.verdict === 'typo') {
    return h('div', { class: 'feedback' }, h('strong', {}, 'Almost — watch the spelling'), h('span', {}, solution))
  }
  return h('div', { class: 'feedback' }, h('strong', {}, 'Not quite'), h('span', {}, 'Correct answer: ', h('b', {}, solution)))
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)]
}

function renderLesson() {
  const s = state.reply ? state.reply.session : state.session
  const ex = currentExercise(state.session)
  if (!ex) {
    return
  }
  let dockClass = 'dock'
  if (state.reply) {
    dockClass = state.reply.verdict === 'wrong' ? 'dock bad' : 'dock good'
  }
  const action = state.reply
    ? h('button', { class: 'primary', id: 'continue', onclick: continueLesson }, 'Continue')
    : h('button', { class: 'primary', id: 'check', disabled: state.input.trim() === '', onclick: checkAnswer }, 'Check')

  show(
    h('header', { class: 'lesson-top' },
      h('button', { class: 'close', 'aria-label': 'Leave lesson', onclick: quitLesson }, '✕'),
      progressBar(s.right / Math.max(1, s.total)),
      state.session.seconds ? h('span', { class: 'clock', id: 'clock' }, clockText()) : null,
      h('span', { class: 'hearts', 'aria-label': `${s.hearts} hearts left` }, hearts(s.hearts))),
    h('section', { class: 'exercise' },
      h('div', { class: 'kind' }, kindLabel(ex)),
      ex.kind === 'Read' ? storyView(ex) : null,
      h('h2', { class: 'prompt' }, promptOf(ex)),
      exerciseView(ex)),
    h('footer', { class: dockClass }, state.reply ? feedbackView() : null, action),
  )
  if (state.reply) {
    document.getElementById('continue')?.focus()
  }
}

function checkAnswer() {
  if (state.reply || state.input.trim() === '') {
    return
  }
  state.reply = state.engine.answer({ session: state.session, input: state.input })
  navigator.vibrate?.(VIBRATIONS[state.reply.verdict])
  if (state.session.seconds && state.reply.verdict === 'right') {
    continueLesson()
    return
  }
  renderLesson()
}

function continueLesson() {
  const reply = state.reply
  state.session = reply.session
  if (reply.done) {
    finishLesson()
    return
  }
  nextExercise()
}

/** The result heading and message for a round that was passed or not. */
function resultText(session, passed) {
  if (!passed) {
    const title = session.hearts > 0 ? 'Time is up' : 'Out of hearts'
    if (session.lesson.startsWith('test:')) {
      return { title, message: 'You lost nothing. Try the exam again, or do the unit\u2019s lessons first.' }
    }
    return { title, message: session.missed.length ? 'The words you missed are waiting in review. Try again!' : 'So close. Try again!' }
  }
  if (session.lesson.startsWith('test:')) {
    return { title: 'Unit completed', message: 'You can go on from here. Words that were new to you will come up in practice.' }
  }
  let title = 'Lesson complete'
  if (session.lesson === 'review') {
    title = 'Review done'
  } else if (session.lesson.startsWith('challenge:')) {
    title = 'Challenge beaten'
  } else if (session.lesson.startsWith('read:')) {
    title = 'Text finished'
  }
  return { title, message: withReadings(state.course.passed) }
}

function finishLesson() {
  stopTimer()
  const before = state.progress
  const session = state.session
  const done = state.engine.finish({ progress: before, session, today: today() })
  state.progress = done.progress
  saveProgress()
  state.session = null
  const passed = session.hearts > 0 && session.at >= session.queue.length
  const { title, message } = resultText(session, passed)
  const answered = session.at
  const accuracy = answered ? Math.round((session.right / answered) * 100) : 0
  const streak = state.engine.outline({ lang: state.course.lang, progress: state.progress, today: today() }).streak

  show(h('section', { class: 'result' },
    h('div', { class: 'seal', 'aria-hidden': 'true' }, passed ? state.course.seal : '💔'),
    h('h2', {}, title),
    h('p', {}, message),
    h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('small', {}, 'XP'), h('strong', {}, `+${done.gained}`)),
      h('div', { class: 'tile' }, h('small', {}, 'Accuracy'), h('strong', {}, `${accuracy}%`)),
      h('div', { class: 'tile' }, h('small', {}, 'Streak'), h('strong', {}, `🔥 ${streak}`))),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', id: 'continue', onclick: renderHome }, 'Continue'),
      passed ? null : h('button', { class: 'secondary', onclick: () => startLesson(session.lesson) }, 'Try again'))))
  document.getElementById('continue')?.focus()
}

document.addEventListener('keydown', (event) => {
  if (!state.session || event.target.tagName === 'TEXTAREA' || document.querySelector('dialog[open]')) {
    return
  }
  const ex = currentExercise(state.session)
  if (event.key === 'Enter') {
    const button = document.getElementById(state.reply ? 'continue' : 'check')
    if (button && !button.disabled) {
      event.preventDefault()
      button.click()
    }
    return
  }
  if (!state.reply && (ex?.kind === 'Choose' || ex?.kind === 'Read' || (ex?.kind === 'Fill' && !ex.typed)) && /^[1-9]$/.test(event.key) && Number(event.key) <= ex.options.length) {
    choose(Number(event.key))
  }
})

async function boot() {
  try {
    const response = await fetch('learner.wasm')
    state.engine = await createEngine(await response.arrayBuffer())
  } catch (error) {
    show(h('p', { class: 'loading' }, `Couldn't start Learner: ${error.message}`))
    return
  }
  renderHub()
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js')
}

boot()
