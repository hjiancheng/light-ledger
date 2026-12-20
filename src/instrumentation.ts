export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { openDb } = await import('./lib/db');
      openDb();
    } catch (error) {
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'error',
          msg: 'database init failed at startup',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
}
