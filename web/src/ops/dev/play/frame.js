// Runs inside a sandboxed frame without an origin of its own, so what is run
// here has no part in Klyro's storage. It only starts and ends workers.
let worker
/** more than anybody reads; what sends more only wants to be stopped */
const MOST = 20000
const MOST_TEXT = 20_000_000
addEventListener('message', ({ data, source }) => {
  if (source !== parent) return
  worker?.terminate()
  worker = undefined
  if (data?.stop) return
  const tell = (message) => parent.postMessage({ ...message, run: data.run }, '*')
  const code = new Blob([data.code], { type: 'text/javascript' })
  try {
    // not as a module: browsers refuse those to a frame without an origin
    worker = new Worker(URL.createObjectURL(code))
  } catch (err) {
    tell({ kind: 'error', text: String(err) })
    tell({ kind: 'failed', text: '' })
    return
  }
  let count = 0
  let size = 0
  worker.onmessage = ({ data: said }) => {
    // code can send messages of its own, and none of them may speak for this frame
    if (said?.kind === 'ready') return
    count++
    size += String(said?.text ?? '').length
    if (count <= MOST && size <= MOST_TEXT) {
      // nothing but what is shown goes on; anything else could be made as large as one likes
      tell({ kind: said?.kind, text: String(said?.text ?? '').slice(0, 25000), line: said?.line })
      return
    }
    worker?.terminate()
    worker = undefined
    tell({ kind: 'flood', text: '' })
    tell({ kind: 'toomuch', text: '' })
  }
  worker.onerror = (event) => {
    event.preventDefault()
    tell({ kind: 'error', text: event.message || '', line: event.lineno })
    if (/SyntaxError/.test(event.message)) tell({ kind: 'failed', text: '' })
  }
})
parent.postMessage({ kind: 'ready' }, '*')
