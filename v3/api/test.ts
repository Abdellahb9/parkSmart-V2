import { test } from "node:test";
import assert from "node:assert/strict";
import { database, seed } from "./db.ts";
import { application } from "./app.ts";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
test("ParkSmart workflows", async (t) => {
  const db = await database(process.env.TEST_DATABASE_URL);
  await seed(db, "ParkTest123");
  const server = application(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.close();
    await db.close();
  });
  const base =
    "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/";
  async function call(path: string, body?: object, token = "", expected = 200) {
    const res = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status, expected, path + JSON.stringify(data));
    return data;
  }
  const login = async (role: string) =>
    (
      await call("login", {
        email: role + "@park.test",
        password: "ParkTest123",
      })
    ).token;
  const [driver, owner, tech, admin] = await Promise.all(
    ["driver", "owner", "technician", "admin"].map(login),
  );
  const date = (mins: number) =>
    new Date(Date.now() + mins * 60000).toISOString();
  const privateBooking = {
    place: 1,
    space: 12,
    plate: "299-A-15",
    start: date(-0.2),
    end: date(60),
    method: "cash",
  };
  await t.test("one winner, owner check-in and cash settlement", async () => {
    const results = await Promise.all(
      [1, 2].map(async () => {
        const res = await fetch(base + "book", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer " + driver,
          },
          body: JSON.stringify(privateBooking),
        });
        return res.status;
      }),
    );
    assert.deepEqual(results.sort(), [200, 409]);
    const [stay] = await call("stays", undefined, driver);
    assert.equal(stay.label, "B12");
    await assert.rejects(
      db.query(`INSERT INTO stays(driver,place,space,plate,starts,ends,status,method,amount)
        SELECT driver,place,space,plate,starts,ends,status,method,amount FROM stays WHERE id=$1`, [stay.id]),
      {code:"23P01"},
    );
    await call("checkin", { id: stay.id }, driver, 403);
    await call("checkin", { id: stay.id }, owner);
    await call("checkout", { id: stay.id }, owner, 409);
    assert.ok(
      (await call("checkout", { id: stay.id, cash: true }, owner)).paid,
    );
  });
  await t.test("overstay and remaining window", async () => {
    const old = await call("book", { ...privateBooking, space: 1 }, driver);
    await call("checkin", { id: old.id }, owner);
    await db.query(
      "UPDATE stays SET starts=now()-interval '2 hours',ends=now()-interval '1 hour' WHERE id=$1",
      [old.id],
    );
    const current = await call(
      "book",
      { ...privateBooking, space: 2, start: date(20), end: date(80) },
      driver,
    );
    await db.query(
      "UPDATE stays SET space=1,starts=now()-interval '5 minutes' WHERE id=$1",
      [current.id],
    );
    await call(
      "book",
      { ...privateBooking, space: 3, start: date(50), end: date(95) },
      driver,
    );
    const alternatives = await call(
      "alternatives?id=" + current.id,
      undefined,
      owner,
    );
    const ownerStays=await call("stays",undefined,owner);
    assert.equal(ownerStays.find((s:any)=>s.id===current.id).contact,"driver@park.test");
    assert.equal((await call("stays",undefined,driver))[0].contact,undefined);
    assert.ok(!alternatives.some((x: any) => x.id === 3 || x.id === 1));
    await call("move", { id: current.id, space: 3 }, owner, 409);
    await call("move", { id: current.id, space: 4 }, owner);
    await call("checkin", { id: current.id }, owner);
  });
  await t.test("street inspection, review and access", async () => {
    const request = {
      place: 3,
      plate: "111-A-22",
      minutes: 60,
      method: "cash",
    };
    await call("book", request, driver, 400);
    const street = await call("book", { ...request, method: "online" }, driver);
    const places = await call(
      "places?start=" + date(1) + "&end=" + date(62),
      undefined,
      driver,
    );
    assert.equal(places[2].estimate, 19);
    const byPlate = await call("inspect", request, tech);
    assert.equal(byPlate.reason, null);
    assert.deepEqual(
      byPlate,
      await call("inspect", { place: 3, qr: street.id }, tech),
    );
    await call("report", request, tech, 409);
    await call("end", { id: street.id }, driver);
    const report = await call("report", request, tech);
    await call("review", { id: report.id }, owner, 403);
    assert.ok((await call("review", { id: report.id }, admin)).reviewed);
    await call(
      "accounts",
      { role: "owner", email: "other@park.test", password: "ParkTest123" },
      admin,
    );
    const other = await login("other");
    assert.deepEqual(await call("stays", undefined, other), []);
    await call("checkout", { id: street.id }, other, 404);
  });
});
