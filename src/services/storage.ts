const allowed = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maximumBytes = 1024 * 1024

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
): Promise<string> {
  if (!allowed.has(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.')
  if (file.size > maximumBytes || file.size === 0)
    throw new Error('Choose an image between 1 byte and 1 MB.')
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
