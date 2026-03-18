import path from 'path';
import fs from 'fs/promises';
import storageConfig from '../config/storage';

export interface SavedFile {
  filename: string;
  url: string;
  localPath: string;
}

/**
 * Given a file that multer has already written to disk,
 * return the public URL for that file.
 */
export function getPublicUrl(filename: string): string {
  return `${storageConfig.baseUrl}/${filename}`;
}

/**
 * Delete a locally-stored file by its filename.
 * Silently ignores missing files.
 */
export async function deleteLocalFile(filename: string): Promise<void> {
  const filePath = path.join(storageConfig.localPath, filename);
  try {
    await fs.unlink(filePath);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`[StorageService] Failed to delete ${filePath}:`, err);
    }
  }
}

/**
 * Derive the filename from a local path that multer produced.
 */
export function filenameFromPath(localPath: string): string {
  return path.basename(localPath);
}
