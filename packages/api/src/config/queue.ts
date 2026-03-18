import { Queue, Worker, QueueEvents } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import dotenv from 'dotenv';

dotenv.config();

function getRedisConnectionOptions(): ConnectionOptions {
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  try {
    const parsed = new URL(url);
    return {
      host: parsed.hostname,
      port: parseInt(parsed.port || '6379', 10),
      password: parsed.password || undefined,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    };
  } catch {
    return { host: 'localhost', port: 6379, maxRetriesPerRequest: null };
  }
}

export const IMAGE_PROCESSING_QUEUE = 'image-processing';

let imageProcessingQueue: Queue | null = null;

export function getImageProcessingQueue(): Queue {
  if (!imageProcessingQueue) {
    imageProcessingQueue = new Queue(IMAGE_PROCESSING_QUEUE, {
      connection: getRedisConnectionOptions(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }
  return imageProcessingQueue;
}

export async function closeQueueConnections(): Promise<void> {
  if (imageProcessingQueue) {
    await imageProcessingQueue.close();
    imageProcessingQueue = null;
  }
}

export { Queue, Worker, QueueEvents };
