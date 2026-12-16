import { Pool } from 'pg';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';

const STORAGE_GATE = 1262703698;
const MUTATION_LOCK = 1262703699;
const globalStorage = globalThis as typeof globalThis & { storagePool?: Pool };
const pool = globalStorage.storagePool ??= new Pool({ connectionString: process.env.DATABASE_URL,
  max: 12, connectionTimeoutMillis: 5000 });

// A dedicated connection holds the session lock throughout temporary-file use.
// Both colors and the migration script use the same keys and acquisition order.
export async function withStorage<T>(work: () => Promise<T>, exclusive = false): Promise<T | undefined> {
  const client = await pool.connect();
  let locked = false;
  let failed: Error | undefined;
  const onError = (error: Error) => {
    failed = error;
    console.error('Fatal Error: storage lease connection lost', error);
    // Continuing filesystem IO without this session lock could race another color's GC.
    process.exit(1);
  };
  client.on('error', onError);
  try {
    const result = await client.query(exclusive ? 'SELECT pg_try_advisory_lock($1) AS locked'
      : 'SELECT pg_advisory_lock_shared($1)', [STORAGE_GATE]);
    locked = exclusive ? result.rows[0].locked : true;
    if (!locked) return undefined;
    return await work();
  } finally {
    if (locked && !failed) await client.query(exclusive ? 'SELECT pg_advisory_unlock($1)'
      : 'SELECT pg_advisory_unlock_shared($1)', [STORAGE_GATE]).catch((error: Error) => { failed = error; });
    client.off('error', onError);
    client.release(failed);
  }
}

export function fileTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(${MUTATION_LOCK}::bigint)`;
    return work(tx);
  }, { timeout: 60_000, maxWait: 30_000 });
}

// Serialize deployment uploads/config changes/deletion across Blue and Green.
// Acquire after any storage lease and before the file mutation transaction.
export async function withDeploymentLock<T>(id: string, work: () => Promise<T>) {
  const client = await pool.connect();
  let failed: Error | undefined;
  const onError = (error: Error) => {
    failed = error;
    console.error('Fatal Error: deployment lease connection lost', error);
    process.exit(1);
  };
  client.on('error', onError);
  try {
    await client.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [`deployment:${id}`]);
    return await work();
  } finally {
    if (!failed) await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [`deployment:${id}`])
      .catch((error: Error) => { failed = error; });
    client.off('error', onError);
    client.release(failed);
  }
}
