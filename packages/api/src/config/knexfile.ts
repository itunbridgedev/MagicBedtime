import type { Knex } from 'knex';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const config: { [key: string]: Knex.Config } = {
  development: {
    client: 'postgresql',
    connection: process.env.DATABASE_URL || {
      host: 'localhost',
      port: 5432,
      database: 'magicbedtime',
      user: 'magicbedtime',
      password: 'magicbedtime',
    },
    pool: { min: 2, max: 10 },
    migrations: {
      directory: path.resolve(__dirname, '../db/migrations'),
      extension: 'ts',
      loadExtensions: ['.ts', '.js'],
    },
    seeds: {
      directory: path.resolve(__dirname, '../db/seeds'),
      extension: 'ts',
      loadExtensions: ['.ts', '.js'],
    },
  },

  production: {
    client: 'postgresql',
    connection: process.env.DATABASE_URL,
    pool: { min: 2, max: 10 },
    migrations: {
      directory: path.resolve(__dirname, '../db/migrations'),
      loadExtensions: ['.js'],
    },
    seeds: {
      directory: path.resolve(__dirname, '../db/seeds'),
      loadExtensions: ['.js'],
    },
  },
};

module.exports = config;
export default config;
