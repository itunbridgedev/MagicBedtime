import knex, { Knex } from 'knex';
import dotenv from 'dotenv';

dotenv.config();

const config: Knex.Config = {
  client: 'postgresql',
  connection: process.env.DATABASE_URL || {
    host: 'localhost',
    port: 5432,
    database: 'magicbedtime',
    user: 'magicbedtime',
    password: 'magicbedtime',
  },
  pool: {
    min: 2,
    max: 10,
  },
  migrations: {
    directory: '../db/migrations',
    extension: 'ts',
    loadExtensions: ['.ts', '.js'],
  },
  seeds: {
    directory: '../db/seeds',
    extension: 'ts',
    loadExtensions: ['.ts', '.js'],
  },
};

const db = knex(config);

export default db;
export { config as knexConfig };
