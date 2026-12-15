export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { bootstrapMaster } = await import('@/lib/master-auth');
      await bootstrapMaster();
    } catch (error) {
      console.error('Fatal Error: master bootstrap failed', error);
      process.exit(1);
    }
  }
}
