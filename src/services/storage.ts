const allowed = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maximumBytes = 1024 * 1024
export const liveBillMaximumBytes = 6 * maximumBytes

export interface PrivateStorage {
  uploadProof(
    settlementId: string,
    file: File,
    onProgress: (percent: number) => void,
  ): Promise<string>
  signedProofUrl(reference: string): Promise<string>
}

export async function readImage(
  file: File,
  onProgress?: (percent: number) => void,
  limit = maximumBytes,
): Promise<string> {
  if (!allowed.has(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.')
  if (file.size > limit || file.size === 0)
    throw new Error(`Choose an image between 1 byte and ${limit / maximumBytes} MB.`)
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100))
    }
    reader.onerror = () => reject(new Error('This image could not be read.'))
    reader.onload = () => {
      onProgress?.(100)
      resolve(String(reader.result))
    }
    reader.readAsDataURL(file)
  })
}

/** Narrow to supported raster files; do not render SVG, HTML or arbitrary external URLs. */
export function isAttachmentImage(value: string, limit = maximumBytes) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length > Math.ceil(limit / 3) * 4) return false
  try {
    const encoded = match[2]
    if (encoded.length % 4 !== 0) return false
    const last = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
    if ((encoded.length / 4) * 3 - last > limit) return false
    const content = atob(encoded.slice(0, 16))
    if (match[1] === 'image/png') return content.startsWith('\x89PNG\r\n\x1a\n')
    if (match[1] === 'image/jpeg') return content.startsWith('\xff\xd8\xff')
    return content.startsWith('RIFF') && content.slice(8, 12) === 'WEBP'
  } catch {
    return false
  }
}

export async function readAttachment(
  file: File,
  onProgress?: (percent: number) => void,
  limit = maximumBytes,
) {
  const value = await readImage(file, onProgress, limit)
  if (!isAttachmentImage(value, limit))
    throw new Error('That file is not a supported image. Choose a JPEG, PNG or WebP.')
  const image = new Image()
  image.src = value
  if (typeof image.decode === 'function') {
    try {
      await image.decode()
    } catch {
      throw new Error('That image could not be opened. Choose a different file.')
    }
  }
  return value
}
