import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url', async () => {
  const { createRequire } = await import('node:module')
  const resolve = createRequire(import.meta.url)
  return { default: resolve.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') }
})

const { encryptPdf, readPermissions, setPermissions, WrongPasswordError } = await import('./qpdf')

async function makePdf(): Promise<File> {
  const doc = await PDFDocument.create()
  doc.addPage([200, 300])
  return new File([(await doc.save()) as BlobPart], 'fixture.pdf', { type: 'application/pdf' })
}

const LIMITS = { print: 'low', copy: false, modify: 'form' } as const

describe('permissions', () => {
  it('reports an unlocked file as open to everything', async () => {
    expect(await readPermissions(await makePdf())).toEqual({
      encrypted: false,
      needsOpenPassword: false,
      isOwner: true,
      print: 'full',
      copy: true,
      modify: 'all',
    })
  })

  it.each([
    { print: 'none', copy: false, modify: 'none' },
    { print: 'low', copy: true, modify: 'assembly' },
    { print: 'low', copy: false, modify: 'form' },
    { print: 'full', copy: true, modify: 'annotate' },
    { print: 'full', copy: true, modify: 'all' },
  ] as const)('reads back what it set: %o', async (limits) => {
    const out = await setPermissions(await makePdf(), { ...limits, ownerPassword: 'own' })
    expect(await readPermissions(out.file)).toMatchObject({
      ...limits,
      encrypted: true,
      isOwner: false,
    })
  })

  it('changes a locked file only with its owner password', async () => {
    const locked = (await setPermissions(await makePdf(), { ...LIMITS, ownerPassword: 'own' })).file
    const open = { print: 'full', copy: true, modify: 'all', ownerPassword: 'new' } as const
    await expect(setPermissions(locked, open)).rejects.toBeInstanceOf(WrongPasswordError)
    await expect(setPermissions(locked, { ...open, currentPassword: 'guess' })).rejects.toThrow(
      WrongPasswordError,
    )
    const out = await setPermissions(locked, { ...open, currentPassword: 'own' })
    expect(await readPermissions(out.file, 'new')).toMatchObject({ isOwner: true, print: 'full' })
  })

  it('does not take the open password for the owner password', async () => {
    const { file } = await encryptPdf(await makePdf(), {
      userPassword: 'open',
      ownerPassword: 'own',
      allowPrinting: false,
      allowCopying: false,
      allowModifying: false,
    })
    await expect(readPermissions(file)).rejects.toThrow('needs a password to open')
    expect(await readPermissions(file, 'open')).toMatchObject({
      isOwner: false,
      needsOpenPassword: true,
      print: 'none',
    })
    await expect(
      setPermissions(file, { ...LIMITS, currentPassword: 'open', ownerPassword: 'x' }),
    ).rejects.toThrow('needs the owner password')

    const out = await setPermissions(file, {
      ...LIMITS,
      currentPassword: 'own',
      openPassword: 'open',
      ownerPassword: 'own',
    })
    expect(await readPermissions(out.file, 'open')).toMatchObject({ ...LIMITS, isOwner: false })
  })

  it('refuses an owner password that would make the limits pointless', async () => {
    const file = await makePdf()
    await expect(setPermissions(file, { ...LIMITS, ownerPassword: '' })).rejects.toThrow()
    await expect(
      setPermissions(file, { ...LIMITS, openPassword: 'same', ownerPassword: 'same' }),
    ).rejects.toThrow('must differ')
  })

  it('says a damaged file is damaged, and leaves the console alone', async () => {
    const before = console.log
    const bad = new File(['not a pdf'], 'bad.pdf', { type: 'application/pdf' })
    await expect(readPermissions(bad)).rejects.toThrow('bad.pdf could not be read as a PDF')
    expect(console.log).toBe(before)
  })
})
