import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { SoloWealthDB } from '../db';
import { AUTOSAVE_FILENAME, writeBackupToDirectory } from '../services/autosaveService';
import { exportDatabaseBackup, prepareBackupImport } from '../services/backupService';

class MockWritableStream {
  chunks: string[] = [];
  closed = false;
  aborted = false;

  constructor(private failOnWrite: boolean) {}

  async write(chunk: string) {
    if (this.failOnWrite) {
      throw new Error('disk full');
    }
    this.chunks.push(chunk);
  }

  async close() {
    this.closed = true;
  }

  async abort() {
    this.aborted = true;
  }
}

class MockDirectoryHandle {
  name = 'solowealth_Export_File';
  streams = new Map<string, MockWritableStream>();
  lastGetFileOptions: { create?: boolean } | undefined;
  failOnWrite = false;

  async getFileHandle(fileName: string, options?: { create?: boolean }) {
    this.lastGetFileOptions = options;
    const stream = new MockWritableStream(this.failOnWrite);
    this.streams.set(fileName, stream);
    return { createWritable: async () => stream };
  }

  asHandle() {
    return this as unknown as FileSystemDirectoryHandle;
  }
}

describe('writeBackupToDirectory', () => {
  it('writes the snapshot as JSON to the autosave file and closes the stream', async () => {
    const directory = new MockDirectoryHandle();
    const snapshot = { settings: [{ currency: 'USD' }], categories: [{ name: 'Food', type: 'expense' }] };

    await writeBackupToDirectory(directory.asHandle(), snapshot);

    const stream = directory.streams.get(AUTOSAVE_FILENAME);
    expect(directory.lastGetFileOptions).toEqual({ create: true });
    expect(stream).toBeDefined();
    expect(stream!.closed).toBe(true);
    expect(JSON.parse(stream!.chunks.join(''))).toEqual(snapshot);
  });

  it('aborts the stream and rethrows when the write fails', async () => {
    const directory = new MockDirectoryHandle();
    directory.failOnWrite = true;

    await expect(writeBackupToDirectory(directory.asHandle(), { settings: [] })).rejects.toThrow('disk full');

    const stream = directory.streams.get(AUTOSAVE_FILENAME);
    expect(stream!.aborted).toBe(true);
    expect(stream!.closed).toBe(false);
  });

  it('produces a file that passes the restore preflight validation', async () => {
    const database = new SoloWealthDB(`autosave-roundtrip-${crypto.randomUUID()}`);
    await database.open();
    try {
      await database.settings.add({ cashBalance: 10, checkingBalance: 0, moneyMarketBalance: 0, emergencyFundBalance: 0, currency: 'USD' } as any);
      const categoryId = await database.categories.add({ name: 'Food', type: 'expense', isSystem: true } as any);
      await database.expenses.add({ date: '2026-07-01', categoryId, merchantName: 'Grocer', amount: 42.5 } as any);

      const directory = new MockDirectoryHandle();
      await writeBackupToDirectory(directory.asHandle(), await exportDatabaseBackup(database));

      const fileContents = directory.streams.get(AUTOSAVE_FILENAME)!.chunks.join('');
      const prepared = prepareBackupImport(JSON.parse(fileContents));

      expect(prepared.summary.totalRecords).toBe(3);
      expect(prepared.data.expenses).toHaveLength(1);
    } finally {
      await database.delete();
    }
  });
});
