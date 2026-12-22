import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'
import type { OutputFile } from '@/ops/types'
import { baseName } from '@/ops/names'
import { pdfLib } from './load'

/**
 * qpdf compiled to WebAssembly, used for the things pdf-lib cannot do:
 * encryption, decryption, structural repair and linearisation.
 *
 * The .wasm ships with the site, so no request ever leaves this origin.
 */

interface QpdfFS {
  writeFile: (path: string, data: Uint8Array) => void
  readFile: (path: string) => Uint8Array
}

interface QpdfInstance {
  callMain: (args: string[]) => number
  FS: QpdfFS
}

export class QpdfError extends Error {}

/**
 * An instance whose printed report can be read back. This build ignores the
 * print hooks and takes hold of console.log and console.error the moment it
 * starts, so they are swapped for that moment and put straight back.
 */
async function createReportingInstance(): Promise<{ instance: QpdfInstance; lines: string[] }> {
  const factory = (await import('@neslinesli93/qpdf-wasm')).default as unknown as (opts: {
    locateFile: () => string
    noExitRuntime?: boolean
  }) => Promise<QpdfInstance>

  const lines: string[] = []
  const collect = (...parts: unknown[]) => void lines.push(parts.join(' '))
  const { log, error } = console
  let starting: Promise<QpdfInstance>
  try {
    console.log = collect
    console.error = collect
    starting = factory({ locateFile: () => wasmUrl, noExitRuntime: true })
  } finally {
    console.log = log
    console.error = error
  }
  return { instance: await starting, lines }
}

/** What went wrong, in words for the person who dropped the file. */
function explain(lines: string[], failure: string): string {
  const report = lines.join('\n')
  if (/invalid password/i.test(report)) {
    return /password/i.test(failure)
      ? 'Wrong password'
      : 'This PDF is password protected. Save an unlocked copy with Decrypt first'
  }
  if (
    !/damaged/.test(failure) &&
    /can't find PDF header|not a PDF file|unable to find|damaged/i.test(report)
  ) {
    // "wrong password" would send someone hunting for a password that is fine
    return /password/i.test(failure)
      ? 'This file is damaged, or not a PDF at all'
      : `${failure}. The file is damaged, or not a PDF at all`
  }
  return failure
}

interface RunOptions {
  file: File
  /** arguments before the input and output paths */
  args: string[]
  suffix: string
  /** message shown when qpdf refuses the file */
  failure: string
}

async function runQpdf({ file, args, suffix, failure }: RunOptions): Promise<OutputFile> {
  const { instance, lines } = await createReportingInstance()
  const input = '/input.pdf'
  const output = '/output.pdf'

  instance.FS.writeFile(input, new Uint8Array(await file.arrayBuffer()))

  let code: number
  try {
    code = instance.callMain([...args, input, output])
  } catch (err) {
    const reason = err instanceof Error && err.message ? err.message : ''
    throw new QpdfError(explain([...lines, reason], failure))
  }

  // qpdf returns 0 for success and 3 for "succeeded with warnings"
  let bytes: Uint8Array | null = null
  try {
    bytes = instance.FS.readFile(output)
  } catch {
    bytes = null
  }

  if (!bytes?.length || (code !== 0 && code !== 3)) {
    throw new QpdfError(explain(lines, failure))
  }
  return {
    file: new File([bytes as BlobPart], `${baseName(file.name)}${suffix}.pdf`, {
      type: 'application/pdf',
    }),
    sourceName: file.name,
    sourceSize: file.size,
    note: code === 3 ? 'done, with warnings' : undefined,
  }
}

/**
 * Why a password cannot be written into a file. The encryption reads 127 bytes
 * at most; a longer one would lock the file with a password that then fails.
 */
export function passwordProblem(password: string): string | undefined {
  return new TextEncoder().encode(password).length > 127
    ? 'That password is too long. Use up to 127 characters, fewer if they are not plain English letters'
    : undefined
}

export interface EncryptParams {
  /** password needed to open the document; empty means anyone can open it */
  userPassword: string
  /** password needed to change permissions; defaults to the user password */
  ownerPassword?: string
  allowPrinting: boolean
  allowCopying: boolean
  allowModifying: boolean
}

export async function encryptPdf(file: File, params: EncryptParams): Promise<OutputFile> {
  const owner = params.ownerPassword?.trim() || params.userPassword
  if (!params.userPassword && !owner) throw new QpdfError('Choose at least one password')
  const problem = passwordProblem(params.userPassword) ?? passwordProblem(owner)
  if (problem) throw new QpdfError(problem)

  const args = [
    '--encrypt',
    // named, because a bare password starting with - or @ is taken for an option
    `--user-password=${params.userPassword}`,
    `--owner-password=${owner}`,
    '--bits=256',
    `--print=${params.allowPrinting ? 'full' : 'none'}`,
    `--extract=${params.allowCopying ? 'y' : 'n'}`,
    `--modify=${params.allowModifying ? 'all' : 'none'}`,
    '--',
  ]

  return runQpdf({
    file,
    args,
    suffix: '-encrypted',
    failure: 'This PDF could not be encrypted',
  })
}

export async function decryptPdf(file: File, password: string): Promise<OutputFile> {
  return runQpdf({
    file,
    args: [`--password=${password}`, '--decrypt'],
    suffix: '-decrypted',
    failure: 'Wrong password, or this PDF cannot be decrypted',
  })
}

export async function repairPdf(file: File): Promise<OutputFile> {
  const failure = 'This file is damaged beyond what can be rebuilt'
  try {
    return await runQpdf({
      file,
      args: ['--object-streams=generate'],
      suffix: '-repaired',
      failure,
    })
  } catch (first) {
    // qpdf's own rebuild of a lost cross-reference table does not run in this
    // build, so a file whose table or its pointer is broken fails outright.
    // pdf-lib reads a file object by object, never trusting that table, so it
    // can recover what qpdf then tidies into a sound file.
    const rescued = await rebuildByScanning(file)
    if (!rescued) throw first
    try {
      const out = await runQpdf({
        file: rescued,
        args: ['--object-streams=generate'],
        suffix: '-repaired',
        failure,
      })
      return {
        ...out,
        file: renamed(out.file, file, '-repaired'),
        sourceName: file.name,
        sourceSize: file.size,
      }
    } catch {
      return {
        file: renamed(rescued, file, '-repaired'),
        sourceName: file.name,
        sourceSize: file.size,
      }
    }
  }
}

function renamed(bytes: File, source: File, suffix: string): File {
  return new File([bytes], `${baseName(source.name)}${suffix}.pdf`, { type: 'application/pdf' })
}

/** The document as pdf-lib can piece it together, or null when it has no pages. */
async function rebuildByScanning(file: File): Promise<File | null> {
  try {
    const { PDFDocument } = await pdfLib()
    const doc = await PDFDocument.load(await file.arrayBuffer(), {
      throwOnInvalidObject: false,
      updateMetadata: false,
    })
    if (!doc.getPageCount()) return null
    return new File([(await doc.save()) as BlobPart], file.name, { type: 'application/pdf' })
  } catch {
    return null
  }
}

export async function linearizePdf(file: File): Promise<OutputFile> {
  return runQpdf({
    file,
    args: ['--linearize'],
    suffix: '-web',
    failure: 'This PDF could not be linearised',
  })
}

/**
 * Rewrites the file from the trailer down. qpdf rebuilds the object table by
 * walking what is actually reachable, so anything that was merely unlinked —
 * a deleted annotation, a dropped attachment, an unhooked XMP packet — is not
 * written out at all. pdf-lib alone cannot do this: it serialises every object
 * ever registered, reachable or not.
 */
export async function collectGarbagePdf(file: File): Promise<OutputFile> {
  return runQpdf({
    file,
    args: ['--object-streams=generate', '--remove-unreferenced-resources=yes'],
    suffix: '-tidied',
    failure: 'This PDF could not be rebuilt',
  })
}

/**
 * The same document with nothing compressed, so its bytes can be searched for
 * a name that is supposed to be gone. Compressed streams would hide it.
 */
export async function expandPdf(file: File): Promise<OutputFile> {
  return runQpdf({
    file,
    args: ['--stream-data=uncompress', '--object-streams=disable', '--decode-level=all'],
    suffix: '-expanded',
    failure: 'This PDF could not be expanded',
  })
}

export type PrintPermission = 'none' | 'low' | 'full'
/** Each level includes the ones before it. */
export type ModifyPermission = 'none' | 'assembly' | 'form' | 'annotate' | 'all'

export interface PdfPermissions {
  print: PrintPermission
  copy: boolean
  modify: ModifyPermission
}

export interface PermissionReport extends PdfPermissions {
  encrypted: boolean
  /** a password is needed just to open the file */
  needsOpenPassword: boolean
  /** the password given is the one that may change permissions */
  isOwner: boolean
}

/** The file is locked and the password given, if any, does not open it. */
export class WrongPasswordError extends QpdfError {}

const OPEN_TO_ALL: PdfPermissions = { print: 'full', copy: true, modify: 'all' }

async function askEncryption(file: File, password: string) {
  const { instance, lines } = await createReportingInstance()
  instance.FS.writeFile('/input.pdf', new Uint8Array(await file.arrayBuffer()))
  const code = instance.callMain([`--password=${password}`, '--show-encryption', '/input.pdf'])
  return { ok: code === 0 || code === 3, lines }
}

/** What a PDF lets its readers do, and whether the password given may change that. */
export async function readPermissions(file: File, password = ''): Promise<PermissionReport> {
  const { ok, lines } = await askEncryption(file, password)
  if (!ok) {
    if (lines.some((l) => /invalid password/i.test(l))) {
      throw new WrongPasswordError(
        password ? 'That password does not open this PDF' : 'This PDF needs a password to open',
      )
    }
    throw new QpdfError(`${file.name} could not be read as a PDF`)
  }
  if (lines.some((l) => /not encrypted/i.test(l))) {
    return { ...OPEN_TO_ALL, encrypted: false, needsOpenPassword: false, isOwner: true }
  }

  const allows = (what: string) => lines.some((l) => l.trim() === `${what}: allowed`)
  const modify: ModifyPermission = allows('modify anything')
    ? 'all'
    : allows('modify annotations')
      ? 'annotate'
      : allows('modify forms')
        ? 'form'
        : allows('modify document assembly')
          ? 'assembly'
          : 'none'
  return {
    encrypted: true,
    needsOpenPassword: password ? !(await askEncryption(file, '')).ok : false,
    isOwner: lines.some((l) => /password is owner password/i.test(l)),
    print: allows('print high resolution')
      ? 'full'
      : allows('print low resolution')
        ? 'low'
        : 'none',
    copy: allows('extract for any purpose'),
    modify,
  }
}

export interface SetPermissionsParams extends PdfPermissions {
  /** the file's current owner password; ignored when the file is not locked */
  currentPassword?: string
  /** needed to open the result; empty means anyone can open it */
  openPassword?: string
  /** needed to change the permissions again */
  ownerPassword: string
}

/**
 * Rewrites what readers are allowed to do. A locked file is only changed with
 * its owner password: qpdf itself would not insist, so it is checked here.
 */
export async function setPermissions(
  file: File,
  params: SetPermissionsParams,
): Promise<OutputFile> {
  if (!params.ownerPassword) throw new QpdfError('Choose an owner password')
  if (params.openPassword && params.openPassword === params.ownerPassword) {
    // whoever can open it could then change it, and the limits would mean nothing
    throw new QpdfError('The owner password must differ from the one that opens the file')
  }
  const current = params.currentPassword ?? ''
  const before = await readPermissions(file, current)
  if (before.encrypted && !before.isOwner) {
    throw new WrongPasswordError('Changing these permissions needs the owner password')
  }

  return runQpdf({
    file,
    args: [
      ...(before.encrypted ? [`--password=${current}`] : []),
      '--encrypt',
      // named, because a bare password starting with - or @ is taken for an option
      `--user-password=${params.openPassword ?? ''}`,
      `--owner-password=${params.ownerPassword}`,
      '--bits=256',
      `--print=${params.print}`,
      `--extract=${params.copy ? 'y' : 'n'}`,
      `--modify=${params.modify}`,
      '--',
    ],
    suffix: '-permissions',
    failure: 'The permissions of this PDF could not be changed',
  })
}
