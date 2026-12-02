import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IDEMPOTENT_SKIP_ERRNOS = new Set([
  1060, // ER_DUP_FIELDNAME: Duplicate column name
  1061, // ER_DUP_KEYNAME: Duplicate key name
  1826, // ER_FK_DUP_NAME: Duplicate foreign key constraint name
]);

function splitSqlStatements(sql) {
  const withoutLineComments = sql
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');

  return withoutLineComments
    .split(/;\s*(?:\r?\n|$)/)
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

export async function runMigrations() {
  const bootstrapConnection = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    timezone: 'Z',
    multipleStatements: true,
  });

  try {
    await bootstrapConnection.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    await bootstrapConnection.query(`USE \`${env.DB_NAME}\`;`);

    await bootstrapConnection.query(`
      CREATE TABLE IF NOT EXISTS \`schema_migrations\` (
        \`filename\` VARCHAR(255) NOT NULL,
        \`applied_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`filename\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [appliedRows] = await bootstrapConnection.query(
      'SELECT filename FROM schema_migrations'
    );
    const appliedSet = new Set(appliedRows.map((r) => r.filename));

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = (await fs.readdir(migrationsDir))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const file of files) {
      if (appliedSet.has(file)) {
        console.log(`⏭️  Skipping already-applied migration: ${file}`);
        continue;
      }

      const filePath = path.join(migrationsDir, file);
      const sql = await fs.readFile(filePath, 'utf8');
      const statements = splitSqlStatements(sql);

      console.log(`🔄 Applying migration: ${file} (${statements.length} statements)`);
      for (const stmt of statements) {
        try {
          await bootstrapConnection.query(stmt);
        } catch (err) {
          if (IDEMPOTENT_SKIP_ERRNOS.has(err.errno)) {
            console.log(`   ↳ Skipping already-present schema item (${err.code}): ${err.sqlMessage}`);
            continue;
          }
          throw err;
        }
      }

      await bootstrapConnection.execute(
        'INSERT INTO schema_migrations (filename) VALUES (?)',
        [file]
      );
      console.log(`✅ Applied migration: ${file}`);
    }
  } finally {
    await bootstrapConnection.end();
  }
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  runMigrations()
    .then(() => {
      console.log('🎉 All database migrations completed successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Migration failed:', err);
      process.exit(1);
    });
}
