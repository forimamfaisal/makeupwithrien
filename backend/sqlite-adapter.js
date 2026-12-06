export function sqliteAdapter(db) {
  function statement(query, values = []) {
    const all = () => ({ results: query.all(...values) });
    const run = () => ({ meta: { changes: query.run(...values).changes } });
    return {
      bind: (...params) => statement(query, params),
      first: () => query.get(...values) ?? null,
      all,
      run,
      execute: () => query.columns().length ? all() : run(),
    };
  }
  return {
    prepare: (sql) => statement(db.prepare(sql)),
    batch(queries) {
      db.exec("BEGIN");
      try {
        const results = queries.map((query) => query.execute());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
