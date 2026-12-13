import pg from "pg";

export interface Queryable {
  query<Row = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
}

export interface Tx extends Queryable {
  /** Runs several statements without parameters. */
  exec(sql: string): Promise<void>;
}

export interface Db extends Tx {
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

// int8 columns hold event positions, which stay far below 2^53.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export function connectPostgres(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString });
  const wrap = (client: pg.Pool | pg.PoolClient): Tx => ({
    query: async <Row>(sql: string, params: unknown[] = []) => {
      const result = await client.query(sql, params);
      return { rows: result.rows as Row[] };
    },
    exec: async (sql) => {
      await client.query(sql);
    },
  });

  return {
    ...wrap(pool),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(wrap(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
