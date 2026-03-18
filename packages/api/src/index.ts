import dotenv from 'dotenv';
dotenv.config();

import app from './app';
import db from './config/database';
import { closeQueueConnections } from './config/queue';

const PORT = parseInt(process.env.PORT || '3001', 10);

async function main(): Promise<void> {
  // Verify database connectivity
  try {
    await db.raw('SELECT 1');
    console.log('[DB] PostgreSQL connected');
  } catch (err) {
    console.error('[DB] Failed to connect to PostgreSQL:', err);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`[Server] MagicBedtime API listening on port ${PORT}`);
    console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
  });

  // ─── Graceful Shutdown ─────────────────────────────────────────────────────
  async function shutdown(signal: string): Promise<void> {
    console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);

    server.close(async () => {
      console.log('[Server] HTTP server closed');

      try {
        await closeQueueConnections();
        console.log('[Queue] Connections closed');
      } catch (err) {
        console.error('[Queue] Error closing connections:', err);
      }

      try {
        await db.destroy();
        console.log('[DB] Pool destroyed');
      } catch (err) {
        console.error('[DB] Error destroying pool:', err);
      }

      process.exit(0);
    });

    // Force exit if graceful shutdown takes too long
    setTimeout(() => {
      console.error('[Server] Forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
