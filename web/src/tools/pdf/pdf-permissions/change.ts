import {
  passwordProblem,
  readPermissions,
  setPermissions,
  WrongPasswordError,
  type ModifyPermission,
  type PdfPermissions,
  type PermissionReport,
  type PrintPermission,
} from '@/ops/pdf/core/qpdf'
import type { OutputFile } from '@/ops/types'

export const PRINT_LABELS: Record<PrintPermission, string> = {
  none: 'Not allowed',
  low: 'Low quality only',
  full: 'Allowed',
}

export const MODIFY_LABELS: Record<ModifyPermission, string> = {
  none: 'Nothing',
  assembly: 'Insert, delete and turn pages',
  form: 'The above, and fill in forms',
  annotate: 'The above, and add comments',
  all: 'Everything',
}

/** The same, where there is no list for "the above" to point at. */
export const MODIFY_READOUT: Record<ModifyPermission, string> = {
  none: 'Not allowed',
  assembly: 'Insert, delete and turn pages',
  form: 'Turn pages and fill in forms',
  annotate: 'Turn pages, fill in forms and comment',
  all: 'Allowed',
}

/** What happens to the password asked for on opening. */
export type OpenChoice = 'keep' | 'new' | 'none'

export interface ChangeRequest {
  limits: PdfPermissions
  /** what the file was read with; empty when it opens without a password */
  readWith: string
  /** asked for when `readWith` is not the owner password */
  currentOwner: string
  /** empty keeps the current one */
  newOwner: string
  open: OpenChoice
  /** the new open password, or the present one typed again to keep it */
  openPassword: string
}

export function sameLimits(a: PdfPermissions, b: PdfPermissions): boolean {
  return a.print === b.print && a.copy === b.copy && a.modify === b.modify
}

/** Reads with a password, turning a refusal into a sentence about that password. */
async function readOrRefuse(file: File, password: string, refusal: string) {
  try {
    return await readPermissions(file, password)
  } catch (err) {
    if (err instanceof WrongPasswordError) throw new WrongPasswordError(refusal)
    throw err
  }
}

/**
 * The encryption is written afresh, so the open password has to be handed over
 * again or it would be gone. Nothing here ever leaves it out unasked.
 */
async function openPasswordFor(
  file: File,
  before: PermissionReport,
  request: ChangeRequest,
): Promise<string> {
  if (request.open === 'none') return ''
  if (request.open === 'new') {
    if (!request.openPassword) throw new Error('Type the new password to open the file')
    return request.openPassword
  }
  if (!before.needsOpenPassword) return ''
  // read with the open password itself: that is the one to keep
  if (!before.isOwner) return request.readWith
  const typed = await readOrRefuse(
    file,
    request.openPassword,
    'The open password you typed does not open this PDF. Nothing was changed',
  )
  if (typed.isOwner) {
    throw new WrongPasswordError(
      'You typed the owner password as the one to open the file. Type the open password, or choose a new one',
    )
  }
  return request.openPassword
}

export async function changePermissions(file: File, request: ChangeRequest): Promise<OutputFile> {
  const before = await readPermissions(file, request.readWith)
  const owner = before.isOwner ? request.readWith : request.currentOwner
  if (before.encrypted && !before.isOwner) {
    const refusal = 'That is not the owner password of this PDF. Nothing was changed'
    if (!(await readOrRefuse(file, owner, refusal)).isOwner) throw new WrongPasswordError(refusal)
  }

  const openPassword = await openPasswordFor(file, before, request)
  const ownerPassword = request.newOwner || owner
  for (const password of [openPassword, ownerPassword]) {
    const problem = passwordProblem(password)
    if (problem) throw new Error(problem)
  }

  const out = await setPermissions(file, {
    ...request.limits,
    currentPassword: owner,
    openPassword,
    ownerPassword,
  })

  // read back rather than assumed: a lock that is not what was asked for is worse than none
  const after = await readPermissions(out.file, ownerPassword)
  if (!sameLimits(after, request.limits) || after.needsOpenPassword !== Boolean(openPassword)) {
    throw new Error('The new file did not keep these settings, so it is not offered')
  }
  return {
    ...out,
    note: !openPassword
      ? 'opens without a password'
      : request.open === 'keep'
        ? 'same password to open'
        : 'new password to open',
  }
}
