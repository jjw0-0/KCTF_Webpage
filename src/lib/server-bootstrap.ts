import { bootstrapMaster } from '@/lib/master-auth';
import { reconcileStorage } from '@/lib/stored-files';

const state = globalThis as typeof globalThis & { fileWorker?: NodeJS.Timeout; fileWorkerBusy?: boolean; storageReady?: boolean };
export function isStorageReady() { return state.storageReady === true; }

export async function initializeServer() {
  if (state.storageReady) return;
  try {
    await bootstrapMaster();
    const deadline = Date.now() + 120_000;
    while (!(await reconcileStorage(true))) {
      if (Date.now() > deadline) throw new Error('Storage integrity inspection timed out');
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    state.storageReady = true;
    state.fileWorker ??= setInterval(() => {
      if (state.fileWorkerBusy) return;
      state.fileWorkerBusy = true;
      void reconcileStorage().catch((error) => console.error('File cleanup deferred; metadata retained', error))
        .finally(() => { state.fileWorkerBusy = false; });
    }, 15_000);
    state.fileWorker.unref();
  } catch (error) {
    console.error('Fatal Error: server bootstrap failed', error);
    process.exit(1);
  }
}
