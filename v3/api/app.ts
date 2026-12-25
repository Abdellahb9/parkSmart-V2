import express from "express";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { passwordHash, type Database, type Query, type Row } from "./db.ts";

class Failure extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
function check(
  condition: unknown,
  code = "invalid",
  status = 400,
): asserts condition {
  if (!condition) throw new Failure(status, code);
}
function text(input: unknown, max = 100) {
  check(
    typeof input === "string" && input.trim() && input.trim().length <= max,
  );
  return input.trim();
}
function number(input: unknown) {
  const n = Number(input);
  check(Number.isInteger(n) && n > 0 && n <= 1000000);
  return n;
}
function plate(input: unknown) {
  const value = text(input, 25)
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s-]/g, "");
  check(/^[\p{L}\p{N}]{2,20}$/u.test(value));
  return value;
}
function uuid(input: unknown) {
  const id = text(input, 36);
  check(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id));
  return id;
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const availability = `SELECT sp.id,sp.label,sp.place FROM spaces sp
 WHERE NOT EXISTS(SELECT 1 FROM stays s WHERE s.space=sp.id AND s.status IN ('active','reserved')
 AND s.starts<$2 AND s.ends>$1)
 AND NOT EXISTS(SELECT 1 FROM stays s WHERE s.space=sp.id AND s.status='active' AND s.ends<=now())
 ORDER BY sp.label`;
function windowFor(input: Row) {
  const start = new Date(input.start),
    end = new Date(input.end);
  check(
    +start >= Date.now() - 60000 &&
      +end > Date.now() &&
      +end > +start &&
      +end - +start <= 86400000,
    "time",
  );
  return [start.toISOString(), end.toISOString()];
}
async function createAccount(q: Query, body: Row, role: string) {
  const email = text(body.email).toLowerCase(),
    password = text(body.password, 128);
  check(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      password.length >= 8 &&
      ["driver", "owner", "admin", "technician"].includes(role),
  );
  return (
    await q(
      "INSERT INTO accounts(email,password_hash,role) VALUES($1,$2,$3) RETURNING id,email,role",
      [email, passwordHash(password), role],
    )
  )[0];
}
async function inspect(q: Query, body: Row) {
  const place = number(body.place);
  const [zone] = await q(
    "SELECT id FROM places WHERE id=$1 AND zone IS NOT NULL",
    [place],
  );
  check(zone);
  let tag: string;
  if (body.qr) {
    const [match] = await q(
      "SELECT plate FROM stays WHERE id=$1 AND space IS NULL",
      [uuid(body.qr)],
    );
    check(match, "missing", 404);
    tag = match.plate;
  } else tag = plate(body.plate);
  const [stay] = await q(
    `SELECT id,plate,ends,zone,paid,state,place FROM parking WHERE plate=$1 AND zone IS NOT NULL
 AND status IN ('active','finished') ORDER BY (state='active' AND place=$2) DESC,(state='active') DESC, ends DESC LIMIT 1`,
    [tag, place],
  );
  const reason = !stay
    ? "missing"
    : stay.state !== "active"
      ? "expired"
      : stay.place !== place
        ? "zone"
        : !stay.paid
          ? "unpaid"
          : null;
  return { plate: tag, reason, stay };
}
export function application(db: Database) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api", express.json({ limit: "16kb" }));
  app.use("/api", async (req, res) => {
    const body = req.body ?? {},
      q = db.query,
      route = req.method + " " + req.path;
    const send = (data: unknown) => res.json(data);
    res.set("Cache-Control", "no-store");
    if (route === "POST /register")
      return send(await createAccount(q, body, "driver"));
    if (route === "POST /login") {
      const [user] = await q(
        "SELECT * FROM accounts WHERE email=$1 AND enabled",
        [text(body.email).toLowerCase()],
      );
      check(
        user &&
          timingSafeEqual(
            Buffer.from(user.password_hash),
            Buffer.from(
              passwordHash(
                text(body.password, 128),
                user.password_hash.split(":")[0],
              ),
            ),
          ),
        "login",
        401,
      );
      check(!body.role || body.role === user.role, "forbidden", 403);
      const token = randomBytes(32).toString("hex");
      await q("INSERT INTO tokens(digest,account) VALUES($1,$2)", [
        digest(token),
        user.id,
      ]);
      return send({ token, role: user.role, email: user.email });
    }
    const key = digest(req.get("authorization")?.replace(/^Bearer /, "") ?? "");
    const [user] = await q(
      "SELECT id,role,email FROM accounts a JOIN tokens t ON t.account=a.id WHERE digest=$1 AND enabled AND expires>now()",
      [key],
    );
    check(user, "login", 401);
    const { role, id } = user;
    const allow = (...roles: string[]) =>
      check(roles.includes(role), "forbidden", 403);
    if (route === "POST /logout") {
      await q("DELETE FROM tokens WHERE digest=$1", [key]);
      return send({});
    }
    if (route === "GET /places") {
      const places = await q(
        `SELECT p.*, (SELECT count(*)::int FROM spaces WHERE place=p.id) AS total,
 GREATEST(0,p.capacity-(SELECT count(*)::int FROM parking WHERE place=p.id AND state='active')) AS estimate
 FROM places p WHERE $1::text<>'owner' OR p.owner=$2 ORDER BY p.id`,
        [role, id],
      );
      if (role === "driver") {
        const spaces = await q(availability, windowFor(req.query));
        for (const p of places)
          if (!p.zone) p.spaces = spaces.filter((x) => x.place === p.id);
      }
      return send(places);
    }
    if (route === "GET /stays") {
      allow("driver", "owner", "admin");
      const filter =
        role === "driver"
          ? "WHERE driver=$1"
          : role === "owner"
            ? "WHERE owner=$1"
            : "";
      return send(
        await q(
          (role === "owner"
            ? "SELECT parking.*, CASE WHEN blocked THEN (SELECT email FROM accounts WHERE id=parking.driver) END AS contact FROM parking "
            : "SELECT * FROM parking ") +
            filter +
            " ORDER BY starts DESC",
          filter ? [id] : [],
        ),
      );
    }
    if (route === "POST /book") {
      allow("driver");
      const place = number(body.place),
        tag = plate(body.plate);
      return send(
        await db.transaction(async (tx) => {
          const [p] = await tx("SELECT * FROM places WHERE id=$1", [place]);
          check(p);
          const space = p.zone ? null : number(body.space);
          const method = body.method;
          check(method === "online" || (space && method === "cash"));
          const minutes = p.zone ? number(body.minutes) : 0;
          check(minutes <= 1440);
          const now = Date.now();
          const [start, end] = p.zone
            ? [
                new Date(now).toISOString(),
                new Date(now + minutes * 60000).toISOString(),
              ]
            : windowFor(body);
          if (space) {
            const [sp] = await tx(
              "SELECT id FROM spaces WHERE id=$1 AND place=$2 FOR UPDATE",
              [space, place],
            );
            check(sp);
            check(
              (await tx(availability, [start, end])).some(
                (x) => x.id === space,
              ),
              "taken",
              409,
            );
          } else {
            await tx("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [id]);
            check(
              !(
                await tx(
                  "SELECT id FROM parking WHERE driver=$1 AND zone IS NOT NULL AND state='active'",
                  [id],
                )
              ).length,
              "active",
              409,
            );
          }
          const amount =
            Math.ceil((Date.parse(end) - Date.parse(start)) / 3600000) * p.rate;
          const [stay] = await tx(
            `INSERT INTO stays(driver,place,space,plate,starts,ends,status,method,amount,paid)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $8='online' THEN now() END) RETURNING *`,
            [
              id,
              place,
              space,
              tag,
              start,
              end,
              space ? "reserved" : "active",
              method,
              amount,
            ],
          );
          return stay;
        }),
      );
    }
    if (route === "POST /cancel" || route === "POST /end") {
      allow("driver");
      const cancel = route.endsWith("cancel");
      const [stay] = await q(
        `UPDATE stays SET status=$3,closed=now() WHERE driver=$1 AND id=$2 AND ends>now()
 AND ${cancel ? "status='reserved'" : "status='active' AND space IS NULL"} RETURNING *`,
        [id, uuid(body.id), cancel ? "cancelled" : "finished"],
      );
      check(stay, "state", 409);
      return send(stay);
    }
    if (
      route === "POST /checkin" ||
      route === "POST /checkout" ||
      route === "POST /move"
    ) {
      allow("owner");
      return send(
        await db.transaction(async (tx) => {
          const [stay] = await tx(
            "SELECT p.* FROM parking p JOIN stays s ON p.id=s.id WHERE p.owner=$1 AND p.id=$2 FOR UPDATE OF s",
            [id, uuid(body.id)],
          );
          check(stay, "missing", 404);
          if (route.endsWith("checkout")) {
            check(
              stay.status === "active" && (stay.paid || body.cash === true),
              "state",
              409,
            );
            return (
              await tx(
                "UPDATE stays SET status='finished',closed=now(),paid=COALESCE(paid,now()) WHERE id=$1 RETURNING *",
                [stay.id],
              )
            )[0];
          }
          check(
            stay.state === "reserved" && +new Date(stay.starts) <= Date.now(),
            "state",
            409,
          );
          const space = route.endsWith("move")
            ? number(body.space)
            : stay.space;
          if (route.endsWith("move")) check(stay.blocked, "state", 409);
          const [sp] = await tx(
            "SELECT id FROM spaces WHERE id=$1 AND place=$2 FOR UPDATE",
            [space, stay.place],
          );
          check(sp);
          check(
            !(
              await tx(
                "SELECT id FROM stays WHERE space=$1 AND status='active'",
                [space],
              )
            ).length,
            "taken",
            409,
          );
          if (route.endsWith("move")) {
            check(
              (
                await tx(availability, [new Date().toISOString(), stay.ends])
              ).some((x) => x.id === space),
              "taken",
              409,
            );
            return (
              await tx(
                "UPDATE stays SET space=$2,starts=now() WHERE id=$1 RETURNING *",
                [stay.id, space],
              )
            )[0];
          }
          return (
            await tx(
              "UPDATE stays SET status='active' WHERE id=$1 RETURNING *",
              [stay.id],
            )
          )[0];
        }),
      );
    }
    if (route === "GET /spaces") {
      allow("owner", "admin");
      return send(
        await q(
          `SELECT sp.*,s.id AS stay,s.state,s.plate FROM spaces sp JOIN places p ON p.id=sp.place
 LEFT JOIN parking s ON s.space=sp.id AND (s.status='active' OR (s.state='reserved' AND s.starts<=now()))
 WHERE ($1::text='admin' OR p.owner=$2) ORDER BY sp.label`,
          [role, id],
        ),
      );
    }
    if (route === "GET /alternatives") {
      allow("owner");
      const [stay] = await q(
        "SELECT * FROM parking WHERE id=$1 AND owner=$2 AND blocked AND starts<=now()",
        [uuid(req.query.id), id],
      );
      check(stay, "state", 409);
      return send(
        (await q(availability, [new Date().toISOString(), stay.ends])).filter(
          (x) => x.place === stay.place,
        ),
      );
    }
    if (route === "POST /inspect" || route === "POST /report") {
      allow("technician");
      return send(
        await db.transaction(async (tx) => {
          const result = await inspect(tx, body);
          if (route.endsWith("report")) {
            check(result.reason, "state", 409);
            return (
              await tx(
                "INSERT INTO inspections(technician,place,plate,reason) VALUES($1,$2,$3,$4) RETURNING *",
                [id, number(body.place), result.plate, result.reason],
              )
            )[0];
          }
          return result;
        }),
      );
    }
    if (route === "GET /inspections") {
      allow("admin", "technician");
      return send(
        await q(
          `SELECT i.*,p.zone,p.name,p.arabic FROM inspections i JOIN places p ON p.id=i.place
 WHERE $1::text='admin' OR technician=$2 ORDER BY observed DESC`,
          [role, id],
        ),
      );
    }
    if (route === "POST /review") {
      allow("admin");
      const [item] = await q(
        "UPDATE inspections SET reviewer=$1,reviewed=now() WHERE id=$2 AND reviewed IS NULL RETURNING *",
        [id, number(body.id)],
      );
      check(item, "state", 409);
      return send(item);
    }
    if (route === "GET /accounts") {
      allow("admin");
      return send(
        await q("SELECT id,email,enabled,role FROM accounts ORDER BY id"),
      );
    }
    if (route === "POST /accounts") {
      allow("admin");
      return send(await createAccount(q, body, body.role));
    }
    if (route === "POST /toggle") {
      allow("admin");
      const target = number(body.id);
      check(target !== id);
      return send(
        await db.transaction(async (tx) => {
          const [account] = await tx(
            "UPDATE accounts SET enabled=NOT enabled WHERE id=$1 RETURNING enabled",
            [target],
          );
          check(account);
          await tx("DELETE FROM tokens WHERE account=$1", [target]);
          return account;
        }),
      );
    }
    if (route === "POST /places") {
      allow("admin", "owner");
      const zone = body.zone ? text(body.zone, 10) : null;
      check(!zone || (role === "admin" && /^\d+$/.test(zone)));
      const owner = zone ? null : role === "owner" ? id : number(body.owner);
      const lat = Number(body.latitude),
        lon = Number(body.longitude);
      check(
        Math.abs(lat) <= 90 &&
          Math.abs(lon) <= 180 &&
          body.latitude !== "" &&
          body.longitude !== "",
      );
      return send(
        await db.transaction(async (tx) => {
          if (owner)
            check(
              (
                await tx(
                  "SELECT id FROM accounts WHERE id=$1 AND role='owner' AND enabled",
                  [owner],
                )
              ).length,
            );
          const [p] = await tx(
            `INSERT INTO places(name,arabic,rate,latitude,longitude,owner,zone,capacity)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
            [
              text(body.name),
              text(body.arabic),
              number(body.rate),
              lat,
              lon,
              owner,
              zone,
              zone ? number(body.capacity) : null,
            ],
          );
          if (owner) {
            const count = number(body.capacity);
            check(count <= 1000);
            await tx(
              "INSERT INTO spaces(place,label) SELECT $1,'B'||n FROM generate_series(1,$2::int)n",
              [p.id, count],
            );
          }
          return p;
        }),
      );
    }
    if (route === "POST /spaces") {
      allow("owner", "admin");
      const [sp] = await q(
        `INSERT INTO spaces(place,label) SELECT id,$1 FROM places WHERE id=$2 AND owner IS NOT NULL AND ($3::text='admin' OR owner=$4) RETURNING *`,
        [text(body.label, 15), number(body.place), role, id],
      );
      check(sp);
      return send(sp);
    }
    throw new Failure(404, "missing");
  });
  app.use(
    "/api",
    (
      err: any,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err instanceof Failure)
        return res.status(err.status).json({ error: err.message });
      if (["23P01", "23505"].includes(err.code))
        return res.status(409).json({
          error:
            err.code === "23505" && err.constraint !== "occupied"
              ? "duplicate"
              : "taken",
        });
      if (err.status === 400 || ["23503", "23514", "22P02"].includes(err.code))
        return res.status(400).json({ error: "invalid" });
      console.error(err);
      return res.status(500).json({ error: "server" });
    },
  );
  return app;
}
