import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, '../../../database/schema.sql');

export function createPool(dbConfig) {
  return mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port || 3306,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
    connectionLimit: 5,
    waitForConnections: true,
    decimalNumbers: true,
    dateStrings: true,
    timezone: 'Z',
  });
}

const REQUIRED_COLUMNS = [
  {
    table: 'users',
    column: 'default_preset',
    definition: "VARCHAR(32) NOT NULL DEFAULT 'under_1mb' AFTER password_hash",
  },
  {
    table: 'users',
    column: 'default_page_size',
    definition: "VARCHAR(32) NOT NULL DEFAULT 'fit' AFTER default_preset",
  },
  {
    table: 'users',
    column: 'default_filter',
    definition: "VARCHAR(32) NOT NULL DEFAULT 'photo' AFTER default_page_size",
  },
  {
    table: 'users',
    column: 'theme_preference',
    definition: "VARCHAR(16) NOT NULL DEFAULT 'system' AFTER default_filter",
  },
  {
    table: 'conversion_history',
    column: 'tags_json',
    definition: 'TEXT NULL AFTER quality_preset',
  },
];

async function ensureColumns(pool, databaseName) {
  for (const spec of REQUIRED_COLUMNS) {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [databaseName, spec.table, spec.column]
    );

    if (Number(rows[0]?.count || 0) === 0) {
      await pool.query(`ALTER TABLE \`${spec.table}\` ADD COLUMN \`${spec.column}\` ${spec.definition}`);
    }
  }
}

export async function initializeSchema(pool, databaseName) {
  const rawSql = await fs.readFile(SCHEMA_PATH, 'utf8');
  const statements = rawSql
    .split(/;\s*\n/)
    .map((stmt) => stmt.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await pool.query(statement);
  }

  await ensureColumns(pool, databaseName);
}
