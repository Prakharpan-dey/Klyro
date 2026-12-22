import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error a plain build script, not part of the app's type graph
import { assetSources, copyOcrAssets, ENGINES, LANGUAGES } from '../../../../scripts/ocr-assets.mjs'
import { OcrError, runOcr } from './ocr'

/**
 * The OCR engine is served from our own origin, which only works while the
 * files this script copies still exist under the names it expects. A version
 * bump that renames them would otherwise show up as a CDN request the content
 * security policy blocks, in the browser, on the day of the demo.
 */

describe('ocr assets', () => {
  it('finds every engine and language file inside node_modules', () => {
    const sources = assetSources() as Record<string, string>

    for (const [name, source] of Object.entries(sources)) {
      expect(statSync(source).size, `${name} is empty or missing`).toBeGreaterThan(1000)
    }
    for (const engine of ENGINES as string[]) expect(sources[engine]).toBeTruthy()
    for (const language of LANGUAGES as string[]) {
      expect(sources[`lang/${language}.traineddata.gz`]).toBeTruthy()
    }
  })

  it('copies them into the folder the browser asks for', () => {
    const dir = mkdtempSync(join(tmpdir(), 'klyro-ocr-'))
    try {
      const copied = copyOcrAssets(dir) as string[]
      expect(copied).toContain('worker.min.js')
      expect(readdirSync(dir)).toContain('worker.min.js')
      expect(readdirSync(join(dir, 'lang'))).toEqual(
        (LANGUAGES as string[]).map((language) => `${language}.traineddata.gz`),
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('starting the reader', () => {
  afterEach(() => {
    vi.doUnmock('tesseract.js')
  })

  const scan = [new File(['x'], 'scan.png', { type: 'image/png' })]
  const params = { language: 'eng', dpi: 200, output: 'text' } as const

  it('gives up when a language file cannot be used, instead of waiting forever', async () => {
    // the library reports this to errorHandler and never settles its promise
    vi.doMock('tesseract.js', () => ({
      createWorker: (_: string, __: number, options: { errorHandler?: (e: unknown) => void }) => {
        queueMicrotask(() => options.errorHandler?.('initialization failed'))
        return new Promise(() => {})
      },
    }))
    const run = runOcr(scan, params)
    await expect(run).rejects.toThrow(OcrError)
    await expect(run).rejects.toThrow(/could not start/)
  })

  it('says the same when the engine itself does not load', async () => {
    vi.doMock('tesseract.js', () => ({
      createWorker: () => Promise.reject('NetworkError'),
    }))
    await expect(runOcr(scan, params)).rejects.toThrow(/could not start/)
  })
})
