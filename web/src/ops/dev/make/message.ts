import {
  decryptFile,
  encryptFile,
  hasMagic,
  NotKlyroFileError,
  WrongPasswordError,
} from '../../files/crypt'
import { fromBase64, toBase64 } from '../encode/base64'

/**
 * A locked message is the same container Encrypt File makes, written as
 * Base64 so it survives chats and emails. Decrypt File can open it too.
 */
export async function lockText(text: string, password: string): Promise<string> {
  const file = await encryptFile(new Blob([text]), 'message.txt', password)
  return toBase64(new Uint8Array(await file.arrayBuffer()), { wrap: 64 })
}

export async function unlockText(locked: string, password: string): Promise<string> {
  let bytes: Uint8Array | undefined
  try {
    bytes = fromBase64(locked)
  } catch {
    // answered below, together with Base64 that holds something else
  }
  if (!bytes || !hasMagic(bytes)) {
    throw new Error('This is not a message locked here. One starts with S0xZUk8x')
  }
  let file: File
  try {
    file = await decryptFile(new Blob([bytes as BlobPart]), 'this message', password)
  } catch (err) {
    if (err instanceof WrongPasswordError || err instanceof NotKlyroFileError) {
      throw new Error('Wrong password, or part of the message is missing or changed', {
        cause: err,
      })
    }
    throw err
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    )
  } catch (err) {
    throw new Error('A file is locked in here, not a message. Decrypt File can open it', {
      cause: err,
    })
  }
}
