import { supabase } from '../lib/supabase'
import { isAttachmentImage, liveBillMaximumBytes, readAttachment } from './storage'

const bucket = 'splitmate-expense-bills'
const prefix = 'bill:v1:'
const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
const pathPattern = new RegExp(`^${uuid}/${uuid}/${uuid}\\.(jpg|png|webp)$`)

export function billStoragePath(reference?: string) {
  if (!reference?.startsWith(prefix)) return undefined
  const path = reference.slice(prefix.length)
  return pathPattern.test(path) ? path : undefined
}

export async function uploadExpenseBill(value: string, expenseId: string, revisionId: string) {
  if (billStoragePath(value)) return value
  if (!supabase) throw new Error('Shared receipt storage is not configured.')
  if (!isAttachmentImage(value, liveBillMaximumBytes))
    throw new Error('Choose a valid receipt image.')

  const {
    data: { session },
    error: authError,
  } = await supabase.auth.getSession()
  if (authError || !session) throw new Error('Sign in again to upload your receipt.')

  const match = /^data:(image\/(jpeg|png|webp));base64,(.*)$/.exec(value)!
  const extension = match[2] === 'jpeg' ? 'jpg' : match[2]
  const path = `${session.user.id}/${expenseId}/${revisionId}.${extension}`
  if (!pathPattern.test(path)) throw new Error('Invalid receipt location.')

  const bytes = Uint8Array.from(atob(match[3]), (character) => character.charCodeAt(0))
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, new Blob([bytes], { type: match[1] }), {
      contentType: match[1],
      cacheControl: '0',
      upsert: false,
    })
  if (error) {
    // Reconfirming the same review reuses the same immutable object after a lost response.
    const status = (error as { statusCode?: string }).statusCode
    if (status !== '409' && !(status === '400' && /already exists/i.test(error.message)))
      throw new Error(`Could not upload the receipt: ${error.message}`)
  }
  return prefix + path
}

export async function loadExpenseBill(reference: string, signal: AbortSignal) {
  const path = billStoragePath(reference)
  if (!supabase || !path) throw new Error('Receipt unavailable.')
  const { data, error } = await supabase.storage
    .from(bucket)
    .download(path, {}, { signal, cache: 'no-store' })
  if (error || !data) throw new Error('Could not load this receipt. Try again.')
  const file = new File([data], 'receipt', { type: data.type })
  return readAttachment(file, undefined, liveBillMaximumBytes)
}

export async function removeUnattachedExpenseBill(reference?: string) {
  const path = billStoragePath(reference)
  if (supabase && path) await supabase.storage.from(bucket).remove([path])
}
