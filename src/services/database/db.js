import { openDB } from 'idb'
import { APP_CONFIG } from '../../constants/config'

export async function getDB() {
  return openDB(APP_CONFIG.databaseName, 1, {
    upgrade(db) {
      const stores = [
        'users', 'friends', 'conversations', 'messages', 'attachments',
        'pending_messages', 'settings', 'connection_metadata',
      ]
      stores.forEach((name) => {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' })
      })

      db.createObjectStore('app_meta', { keyPath: 'key' })
    },
  })
}

export async function putRecord(storeName, record) {
  const db = await getDB()
  await db.put(storeName, record)
}

export async function getRecord(storeName, id) {
  const db = await getDB()
  return db.get(storeName, id)
}

export async function getAllRecords(storeName) {
  const db = await getDB()
  return db.getAll(storeName)
}

export async function deleteRecord(storeName, id) {
  const db = await getDB()
  await db.delete(storeName, id)
}

export async function clearStore(storeName) {
  const db = await getDB()
  await db.clear(storeName)
}
