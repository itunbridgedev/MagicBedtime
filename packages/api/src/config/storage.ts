import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

export type StorageType = 'local';

export interface StorageConfig {
  type: StorageType;
  localPath: string;
  baseUrl: string;
}

const localPath = path.resolve(
  process.env.STORAGE_LOCAL_PATH || './uploads'
);

// Ensure upload directory exists on startup
if (!fs.existsSync(localPath)) {
  fs.mkdirSync(localPath, { recursive: true });
}

const storageConfig: StorageConfig = {
  type: (process.env.STORAGE_TYPE as StorageType) || 'local',
  localPath,
  baseUrl: process.env.STORAGE_BASE_URL || 'http://localhost:3001/uploads',
};

export default storageConfig;
