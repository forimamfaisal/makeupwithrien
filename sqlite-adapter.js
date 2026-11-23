export function sqliteAdapter(db) {
  function statement(query, values = []) {
    return {
      bind: (...params) => statement(query, params),
      first: () => query.get(...values) ?? null,
      all: () => ({ results: query.all(...values) }),
      run: () => ({ meta: { changes: query.run(...values).changes } }),
    };
  }
  return {
    prepare: (sql) => statement(db.prepare(sql)),
    batch(queries) {
      db.exec("BEGIN");
      try {
        const results = queries.map((query) => query.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
