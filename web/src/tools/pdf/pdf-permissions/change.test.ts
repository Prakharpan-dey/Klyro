import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url', async () => {
  const { createRequire } = await import('node:module')
  const resolve = createRequire(import.meta.url)
  return { default: resolve.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') }
})

const { passwordProblem, readPermissions, setPermissions, WrongPasswordError } =
  await import('@/ops/pdf/core/qpdf')
const { changePermissions } = await import('./change')

const TIGHT = { print: 'none', copy: false, modify: 'none' } as const
const LOOSE = { print: 'full', copy: true, modify: 'annotate' } as const

const base = {
  limits: LOOSE,
  readWith: '',
  currentOwner: '',
  newOwner: '',
  open: 'keep',
  openPassword: '',
} as const

async function plain(): Promise<File> {
  const doc = await PDFDocument.create()
  doc.addPage()
  return new File([(await doc.save()) as BlobPart], 'a.pdf', { type: 'application/pdf' })
}

const locked = async (openPassword = '') =>
  (await setPermissions(await plain(), { ...TIGHT, ownerPassword: 'owner', openPassword })).file

describe('changePermissions', () => {
  it('locks an open file with an owner password, and needs one', async () => {
    const file = await plain()
    await expect(changePermissions(file, { ...base, limits: TIGHT })).rejects.toThrow('owner')
    const out = await changePermissions(file, { ...base, limits: TIGHT, newOwner: 'mine' })
    expect(await readPermissions(out.file)).toMatchObject({ ...TIGHT, isOwner: false })
    expect(out.note).toBe('opens without a password')
  })

  it('changes a file with limits only for its owner', async () => {
    const file = await locked()
    for (const currentOwner of ['', 'guess']) {
      await expect(changePermissions(file, { ...base, currentOwner })).rejects.toThrow(
        'not the owner password',
      )
    }
    const out = await changePermissions(file, { ...base, currentOwner: 'owner' })
    // the owner password stays when no new one is given
    expect(await readPermissions(out.file, 'owner')).toMatchObject({ ...LOOSE, isOwner: true })
  })

  it('keeps the open password it was read with', async () => {
    const file = await locked('open')
    await expect(changePermissions(file, { ...base, readWith: 'open' })).rejects.toBeInstanceOf(
      WrongPasswordError,
    )
    const out = await changePermissions(file, {
      ...base,
      readWith: 'open',
      currentOwner: 'owner',
    })
    await expect(readPermissions(out.file)).rejects.toThrow('needs a password')
    expect(await readPermissions(out.file, 'open')).toMatchObject({ ...LOOSE, isOwner: false })
  })

  it('asks for the open password again when read with the owner one', async () => {
    const file = await locked('open')
    const request = { ...base, readWith: 'owner' }
    await expect(changePermissions(file, request)).rejects.toThrow('does not open')
    await expect(changePermissions(file, { ...request, openPassword: 'typo' })).rejects.toThrow(
      'does not open',
    )
    await expect(changePermissions(file, { ...request, openPassword: 'owner' })).rejects.toThrow(
      'typed the owner password',
    )
    const out = await changePermissions(file, { ...request, openPassword: 'open' })
    expect(await readPermissions(out.file, 'open')).toMatchObject({ needsOpenPassword: true })
  })

  it('replaces or removes the open password only when told to', async () => {
    const file = await locked('open')
    const request = { ...base, readWith: 'owner' }
    const fresh = await changePermissions(file, { ...request, open: 'new', openPassword: 'fresh' })
    await expect(readPermissions(fresh.file, 'open')).rejects.toBeInstanceOf(WrongPasswordError)
    expect(await readPermissions(fresh.file, 'fresh')).toMatchObject(LOOSE)
    const none = await changePermissions(file, { ...request, open: 'none' })
    expect(await readPermissions(none.file)).toMatchObject({ needsOpenPassword: false })
  })

  it('refuses passwords that could not be used afterwards', async () => {
    expect(passwordProblem('ordinary pass')).toBeUndefined()
    expect(passwordProblem('é'.repeat(64))).toBeTruthy()
  })

  it.each(['-dash', '@home', '--', 'é ✓'])(
    'takes %s as a password like any other',
    async (newOwner) => {
      const { file } = await changePermissions(await plain(), { ...base, newOwner })
      expect(await readPermissions(file, newOwner)).toMatchObject({ isOwner: true })
    },
  )
})
