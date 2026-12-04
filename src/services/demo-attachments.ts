const databaseName = 'splitmate-demo-attachments-v1'
const storeName = 'images'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not open demo attachment storage.'))
  })
}

export async function loadDemoAttachments(ids: string[]) {
  const result = new Map<string, string>()
  if (!ids.length) return result
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(storeName)
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(new Error('Could not read demo attachments.'))
      const store = transaction.objectStore(storeName)
      for (const id of ids) {
        const request = store.get(id)
        request.onsuccess = () => {
          if (typeof request.result === 'string') result.set(id, request.result)
        }
      }
    })
    return result
  } finally {
    database.close()
  }
}

export async function updateDemoAttachments(
  additions: Map<string, string>,
  deletions: string[] = [],
) {
  if (!additions.size && !deletions.length) return
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(storeName, 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () =>
        reject(
          new Error(
            'Could not save the attachments in this browser. Check your storage and try again.',
          ),
        )
      const store = transaction.objectStore(storeName)
      for (const [id, value] of additions) store.put(value, id)
      for (const id of deletions) store.delete(id)
    })
  } finally {
    database.close()
  }
}
