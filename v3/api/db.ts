import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import pg from "pg";
import { readFile } from "node:fs/promises";
import { randomBytes, scryptSync } from "node:crypto";

export type Row = Record<string, any>;
export type Query = (sql: string, values?: unknown[]) => Promise<Row[]>;
export function passwordHash(
  password: string,
  salt = randomBytes(16).toString("hex"),
) {
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export async function database(url?: string, path = "memory://") {
  const schema = await readFile(
    new URL("./schema.sql", import.meta.url),
    "utf8",
  );
  if (url) {
    const pool = new pg.Pool({ connectionString: url });
    await pool.query(schema);
    return {
      query: (async (sql, args) => (await pool.query(sql, args)).rows) as Query,
      async transaction<T>(work: (q: Query) => Promise<T>) {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const result = await work(
            async (sql, args) => (await c.query(sql, args)).rows,
          );
          await c.query("COMMIT");
          return result;
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
      close: () => pool.end(),
    };
  }
  const db = new PGlite(path, { extensions: { btree_gist } });
  await db.exec(schema);
  return {
    query: (async (sql, args) =>
      (await db.query<Row>(sql, args)).rows) as Query,
    transaction: <T>(work: (q: Query) => Promise<T>) =>
      db.transaction((tx) =>
        work(async (sql, args) => (await tx.query<Row>(sql, args)).rows),
      ),
    close: () => db.close(),
  };
}
export type Database = Awaited<ReturnType<typeof database>>;
export async function seed(db: Database, password: string) {
  await db.transaction(async (q) => {
    if ((await q("SELECT id FROM accounts LIMIT 1")).length) return;
    let owner = 0;
    for (const role of ["driver", "technician", "owner", "admin"]) {
      const [account] = await q(
        "INSERT INTO accounts(email,password_hash,role) VALUES($1,$2,$3) RETURNING id",
        [role + "@park.test", passwordHash(password), role],
      );
      if (role === "owner") owner = account.id;
    }
    for (const [name, arabic, lat, lon, rate] of [
      ["Parking Al Massira", "موقف المسيرة", 27.1537, -13.2005, 8],
      ["Parking du Centre", "موقف المركز", 27.1513, -13.1965, 6],
    ]) {
      const [place] = await q(
        "INSERT INTO places(name,arabic,latitude,longitude,rate,owner) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
        [name, arabic, lat, lon, rate, owner],
      );
      await q(
        "INSERT INTO spaces(place,label) SELECT $1,'B'||n FROM generate_series(1,12)n",
        [place.id],
      );
    }
    await q(`INSERT INTO places(name,arabic,latitude,longitude,rate,zone,capacity) VALUES
 ('Avenue de La Mecque','شارع مكة',27.1547,-13.1975,3,'12',20),
 ('Zone Al Wahda','منطقة الوحدة',27.1568,-13.202,4,'14',15)`);
  });
}
