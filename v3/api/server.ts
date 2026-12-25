import { database, seed } from "./db.ts";
import { application } from "./app.ts";
import express from "express";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";

const url = process.env.DATABASE_URL;
const demo = !url && !process.env.PARKSMART_PASSWORD;
if (!url) await mkdir(".data", { recursive: true });
const db = await database(url, "./.data/parking");
const password = process.env.PARKSMART_PASSWORD || (demo ? "ParkDemo26" : null);
if (password) await seed(db, password);
const app = application(db);
app.get("/api-demo", (_req, res) => res.json({ demo }));
const links: Record<string, string> = {};
for (const role of ["driver", "technician"]) {
  const path = resolve(
    "mobile/build/app/outputs/flutter-apk/app-" + role + "-debug.apk",
  );
  const link = process.env[role.toUpperCase() + "_APP_URL"];
  if (link) links[role] = link;
  else if (demo && existsSync(path)) {
    links[role] = "/downloads/" + role;
    app.get(links[role], (_req, res) => res.download(path));
  }
}
app.get("/apps", (_req, res) => res.json(links));
if (process.argv.includes("--serve")) {
  app.use(express.static(resolve("web/dist")));
  app.get(/^(\/owner|\/admin)$/, (_req, res) =>
    res.sendFile(resolve("web/dist/index.html")),
  );
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: resolve("web"),
    server: { middlewareMode: true, hmr: false },
  });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
export const server = app.listen(port, host, () => {
  const address = server.address();
  if (address && typeof address !== "string")
    console.log("ParkSmart at http://" + host + ":" + address.port);
});
server.on("close", () => db.close());
process.once("SIGINT", () => server.close());
process.once("SIGTERM", () => server.close());
