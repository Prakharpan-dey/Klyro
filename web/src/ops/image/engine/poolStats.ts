/**
 * How busy the image workers are. Apart from the pool itself, as every page
 * shows this and only the image tools need the engine behind it.
 */
export interface PoolStats {
  size: number
  busy: number
  mode: 'workers' | 'main-thread'
}

export const canUseWorkers =
  typeof Worker !== 'undefined' &&
  typeof OffscreenCanvas !== 'undefined' &&
  'convertToBlob' in OffscreenCanvas.prototype

export const poolSize = canUseWorkers
  ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))
  : 0

const listeners = new Set<() => void>()
let stats: PoolStats = { size: poolSize, busy: 0, mode: canUseWorkers ? 'workers' : 'main-thread' }

export function setBusy(busy: number) {
  stats = { ...stats, busy }
  listeners.forEach((l) => l())
}

export const poolStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  getSnapshot: () => stats,
}
