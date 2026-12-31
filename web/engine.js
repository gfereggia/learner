/**
 * Bridge to the Blood game engine compiled to WebAssembly (learner.wasm).
 * Every export takes JSON text and writes JSON text back; see api.blood.
 */
const encoder = new TextEncoder()
const decoder = new TextDecoder()

/**
 * Instantiate the engine from the module's bytes.
 * @param {BufferSource} bytes
 */
export async function createEngine(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {})
  const ex = instance.exports
  if (ex.__wasm_call_ctors) {
    ex.__wasm_call_ctors()
  }

  /**
   * Call one export with a JS value; returns the parsed JSON reply.
   * @param {string} name
   * @param {unknown} request
   */
  const call = (name, request) => {
    const input = encoder.encode(JSON.stringify(request ?? {}))
    const inLen = Math.max(input.length, 1)
    const inPtr = ex.blood_alloc(inLen, 16) >>> 0
    new Uint8Array(ex.memory.buffer, inPtr, input.length).set(input)
    let cap = 16384
    try {
      for (;;) {
        const outPtr = ex.blood_alloc(cap, 16) >>> 0
        const need = ex[name](inPtr, input.length, outPtr, cap) >>> 0
        if (need <= cap) {
          const text = decoder.decode(new Uint8Array(ex.memory.buffer, outPtr, need).slice())
          ex.blood_free(outPtr, cap)
          const reply = JSON.parse(text)
          if (reply && reply.error) {
            throw new Error(reply.error)
          }
          return reply
        }
        ex.blood_free(outPtr, cap)
        cap = need
      }
    } finally {
      ex.blood_free(inPtr, inLen)
    }
  }

  return {
    newProgress: () => call('lr_new', {}),
    outline: ({ lang, progress, today }) => call('lr_outline', { lang, progress, today }),
    start: ({ lang, progress, lesson, seed, today }) => call('lr_start', { lang, progress, lesson, seed, today }),
    answer: ({ session, input }) => call('lr_answer', { session, input }),
    finish: ({ progress, session, today }) => call('lr_finish', { progress, session, today }),
    romaji: ({ word }) => call('lr_romaji', { word }).romaji,
  }
}

/**
 * The exercise a session is on, as `{ kind, ...fields }`, or null when it is over.
 * @param {{ queue: object[], at: number }} session
 */
export function currentExercise(session) {
  const raw = session.queue[session.at]
  if (!raw) {
    return null
  }
  const [kind] = Object.keys(raw)
  return { kind, ...raw[kind] }
}
