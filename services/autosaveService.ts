import { liveQuery } from 'dexie';
import type { Subscription } from 'dexie';
import { db } from '../db';
import { exportDatabaseBackup } from './backupService';

export const AUTOSAVE_FILENAME = 'solowealth_autosave.json';

const CONFIG_DB_NAME = 'SoloWealthAutosaveConfig';
const CONFIG_STORE_NAME = 'keyval';
const DIRECTORY_HANDLE_KEY = 'autosaveDirectoryHandle';
const WRITE_DEBOUNCE_MS = 1500;

export type AutosaveStatus = 'unsupported' | 'off' | 'active' | 'permission-needed' | 'error';

export interface AutosaveState {
  status: AutosaveStatus;
  folderName: string | null;
  lastSavedAt: string | null;
  errorMessage: string | null;
}

// The directory handle cannot live in the main SoloWealthDB: it is not JSON
// serializable, so it would corrupt exports, and restores clear every table.
// A tiny separate IndexedDB database keeps it out of the backup pipeline.
const openConfigDb = () => {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(CONFIG_DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(CONFIG_STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

const withConfigStore = async <T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> => {
  const database = await openConfigDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = operation(database.transaction(CONFIG_STORE_NAME, mode).objectStore(CONFIG_STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
};

const getStoredDirectoryHandle = () => {
  return withConfigStore<FileSystemDirectoryHandle | undefined>('readonly', store => store.get(DIRECTORY_HANDLE_KEY));
};

const storeDirectoryHandle = (handle: FileSystemDirectoryHandle) => {
  return withConfigStore('readwrite', store => store.put(handle, DIRECTORY_HANDLE_KEY));
};

const clearStoredDirectoryHandle = () => {
  return withConfigStore('readwrite', store => store.delete(DIRECTORY_HANDLE_KEY));
};

let state: AutosaveState = {
  status: 'off',
  folderName: null,
  lastSavedAt: null,
  errorMessage: null,
};

const listeners = new Set<() => void>();

const setState = (patch: Partial<AutosaveState>) => {
  state = { ...state, ...patch };
  listeners.forEach(listener => listener());
};

export const subscribeToAutosave = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getAutosaveState = () => state;

export const isFileSystemAccessSupported = () => {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
};

const verifyPermission = async (
  handle: FileSystemDirectoryHandle,
  requestIfNeeded: boolean
): Promise<PermissionState> => {
  const descriptor: FileSystemHandlePermissionDescriptor = { mode: 'readwrite' };

  const current = handle.queryPermission ? await handle.queryPermission(descriptor) : 'granted';
  if (current === 'granted' || !requestIfNeeded || !handle.requestPermission) {
    return current;
  }

  return handle.requestPermission(descriptor);
};

export const writeBackupToDirectory = async (
  handle: FileSystemDirectoryHandle,
  snapshot: Record<string, unknown[]>
) => {
  const fileHandle = await handle.getFileHandle(AUTOSAVE_FILENAME, { create: true });
  const writable = await fileHandle.createWritable();

  // createWritable writes to a temp file and swaps it in on close, so a crash
  // mid-write never truncates the previous good backup.
  try {
    await writable.write(JSON.stringify(snapshot, null, 2));
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
};

let subscription: Subscription | null = null;
let directoryHandle: FileSystemDirectoryHandle | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSnapshot: Record<string, unknown[]> | null = null;
let writeInFlight = false;

const flushPendingSnapshot = async () => {
  if (writeInFlight || !pendingSnapshot || !directoryHandle) return;

  const snapshot = pendingSnapshot;
  pendingSnapshot = null;
  writeInFlight = true;

  try {
    await writeBackupToDirectory(directoryHandle, snapshot);
    setState({ status: 'active', lastSavedAt: new Date().toISOString(), errorMessage: null });
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) {
      setState({ status: 'permission-needed', errorMessage: null });
    } else {
      console.error('Autosave write failed', error);
      setState({
        status: 'error',
        errorMessage: error instanceof Error ? error.message : 'Could not write the backup file.',
      });
    }
  } finally {
    writeInFlight = false;
    if (pendingSnapshot) {
      void flushPendingSnapshot();
    }
  }
};

const scheduleWrite = (snapshot: Record<string, unknown[]>) => {
  pendingSnapshot = snapshot;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    void flushPendingSnapshot();
  }, WRITE_DEBOUNCE_MS);
};

const stopEngine = () => {
  subscription?.unsubscribe();
  subscription = null;
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  pendingSnapshot = null;
};

const startEngine = (handle: FileSystemDirectoryHandle) => {
  stopEngine();
  directoryHandle = handle;
  setState({ status: 'active', folderName: handle.name, errorMessage: null });

  // exportDatabaseBackup reads every table, so liveQuery re-emits a fresh
  // snapshot after any write anywhere in the database.
  subscription = liveQuery(() => exportDatabaseBackup(db)).subscribe({
    next: snapshot => scheduleWrite(snapshot),
    error: error => {
      console.error('Autosave observer failed', error);
      setState({ status: 'error', errorMessage: 'Could not watch the database for changes.' });
    },
  });
};

let initialized = false;

export const initAutosave = async () => {
  if (initialized) return;
  initialized = true;

  // Ask the browser to protect this origin's storage from automatic eviction.
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }

  if (!isFileSystemAccessSupported()) {
    setState({ status: 'unsupported' });
    return;
  }

  try {
    const handle = await getStoredDirectoryHandle();
    if (!handle) {
      setState({ status: 'off' });
      return;
    }

    const permission = await verifyPermission(handle, false);
    if (permission === 'granted') {
      startEngine(handle);
    } else {
      // requestPermission needs a user gesture; keep the handle around and
      // surface a "resume" affordance instead.
      directoryHandle = handle;
      setState({ status: 'permission-needed', folderName: handle.name });
    }
  } catch (error) {
    console.error('Failed to initialize autosave', error);
    setState({ status: 'error', errorMessage: 'Could not load the saved autosave folder.' });
  }
};

export const enableAutosave = async (): Promise<boolean> => {
  if (!isFileSystemAccessSupported() || !window.showDirectoryPicker) {
    setState({ status: 'unsupported' });
    return false;
  }

  try {
    const handle = await window.showDirectoryPicker({ id: 'solowealth-autosave', mode: 'readwrite' });
    await storeDirectoryHandle(handle);
    startEngine(handle);
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return false;
    }
    console.error('Failed to enable autosave', error);
    setState({ status: 'error', errorMessage: 'Could not enable autosave for that folder.' });
    return false;
  }
};

export const resumeAutosave = async (): Promise<boolean> => {
  if (!directoryHandle) {
    const handle = await getStoredDirectoryHandle().catch(() => undefined);
    if (!handle) {
      setState({ status: 'off', folderName: null });
      return false;
    }
    directoryHandle = handle;
  }

  try {
    const permission = await verifyPermission(directoryHandle, true);
    if (permission !== 'granted') {
      return false;
    }
    startEngine(directoryHandle);
    return true;
  } catch (error) {
    console.error('Failed to resume autosave', error);
    setState({ status: 'error', errorMessage: 'Could not regain access to the autosave folder.' });
    return false;
  }
};

export const disableAutosave = async () => {
  stopEngine();
  directoryHandle = null;
  await clearStoredDirectoryHandle().catch(() => {});
  setState({ status: 'off', folderName: null, errorMessage: null });
};

export const saveAutosaveBackupNow = async (): Promise<boolean> => {
  if (!directoryHandle) return false;

  pendingSnapshot = await exportDatabaseBackup(db);
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  await flushPendingSnapshot();
  return getAutosaveState().status === 'active';
};
