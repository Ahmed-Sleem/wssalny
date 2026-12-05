/**
 * D1 Compatibility Adapter for Node 22 `node:sqlite` (`DatabaseSync`).
 * In production Cloudflare Workers, `env.DB` natively provides this exact D1 API.
 */
export function wrapNodeSqliteAsD1(sqliteDb) {
  sqliteDb.exec("PRAGMA foreign_keys = ON;");

  function makePrepared(sql, bound = []) {
    return {
      bind(...args) {
        return makePrepared(sql, args);
      },
      async first(colName) {
        const stmt = sqliteDb.prepare(sql);
        const row = stmt.get(...bound) ?? null;
        if (!row) return null;
        return colName ? row[colName] : row;
      },
      async all() {
        const stmt = sqliteDb.prepare(sql);
        const results = stmt.all(...bound);
        return { success: true, results };
      },
      async run() {
        const stmt = sqliteDb.prepare(sql);
        const info = stmt.run(...bound);
        return {
          success: true,
          meta: {
            changes: Number(info.changes ?? 0),
            last_row_id: Number(info.lastInsertRowid ?? 0),
          },
        };
      },
      // Internal helper for batch()
      _execRaw() {
        const trimmed = sql.trim().toUpperCase();
        const stmt = sqliteDb.prepare(sql);
        if (trimmed.startsWith("SELECT") || /\bRETURNING\b/.test(trimmed)) {
          const results = stmt.all(...bound);
          return { success: true, results, meta: { changes: results.length } };
        }
        const info = stmt.run(...bound);
        return {
          success: true,
          results: [],
          meta: { changes: Number(info.changes ?? 0) },
        };
      },
    };
  }

  return {
    prepare(sql) {
      return makePrepared(sql, []);
    },
    async batch(statements) {
      sqliteDb.exec("BEGIN IMMEDIATE");
      try {
        const out = [];
        for (const s of statements) {
          out.push(s._execRaw());
        }
        sqliteDb.exec("COMMIT");
        return out;
      } catch (err) {
        sqliteDb.exec("ROLLBACK");
        throw err;
      }
    },
    async exec(sql) {
      sqliteDb.exec(sql);
      return { count: 1 };
    },
  };
}
