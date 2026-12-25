# ParkSmart V3

The Laâyoune MVP has a public website, owner and admin dashboards, and separate driver and technician apps. The demo uses fictional parking inventory and simulated online payments. Prices are in MAD per started hour. The booking window is at most 24 hours.

## Local demo

Use Node.js 24 and npm. From this directory run

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd start
```

Open [ParkSmart](http://127.0.0.1:4173), [owner dashboard](http://127.0.0.1:4173/owner) or [admin dashboard](http://127.0.0.1:4173/admin). Use the demo button to sign in on the web. For development, use `npm.cmd run dev` instead of building and starting. If the port is busy, set `$env:PORT=4174` and adjust the mobile API address.

The default local database is embedded PostgreSQL (PGlite) in `.data/parking`. Run one server at a time. The first launch seeds the demo accounts with password `ParkDemo26`.

| Interface | Demo account |
| --- | --- |
| Driver | driver@park.test |
| Technician | technician@park.test |
| Owner | owner@park.test |
| Admin | admin@park.test |

## Mobile apps

Use Flutter 3.38 or later with Android tooling. From `mobile` run

```powershell
flutter pub get
flutter run --flavor driver -t lib/driver.dart
flutter run --flavor technician -t lib/technician.dart
```

Each Android flavor has a separate app ID. The default API address is `http://10.0.2.2:4173/api` for the Android emulator. For a USB device, run `adb reverse tcp:4173 tcp:4173` and pass `--dart-define=API_URL=http://127.0.0.1:4173/api` to the debug build. For iOS, select the Dart target without the Android flavor and supply an HTTPS API address. Separate iOS signing and bundle IDs require Xcode configuration.

The public site links to the Android debug builds when they exist at server startup in demo mode. Set `DRIVER_APP_URL` and `TECHNICIAN_APP_URL` to point to distributed builds.

The map uses OpenStreetMap tiles and requires internet access. The driver can search the listed facilities and zones by name or number. Use the language switch to check French and Arabic layouts.

## Try the workflows

1. Reserve B12 in Parking Al Massira for the current hour. Select cash. In the owner dashboard, scan the QR or find the plate in the reservations list. Check the driver in, then confirm cash collection at checkout.
2. In the admin dashboard, open the parking list and print the QR sign for zone 12. In the driver app, scan it or enter 12. Select a duration and confirm the simulated payment.
3. In the technician app, choose zone 12 and check the same plate or scan the driver’s session QR. End the session, check the plate again, and send the inspection for review. Mark it reviewed in the admin dashboard.

The API tests cover concurrent reservations, replacements for occupied spaces, cash checkout, street estimates, inspections and access restrictions. Tests use a fresh in-memory PostgreSQL instance by default. For a standalone server, set `TEST_DATABASE_URL` to a **new empty disposable database**. The test writes records to it.

## Configuration

Set `DATABASE_URL` in `.env` for a standalone PostgreSQL server. The database user must be able to create tables and enable `btree_gist`. A fresh database requires `PARKSMART_PASSWORD` for the initial accounts and sample inventory. Choose a private password, then remove the setting after initialization. Use a fresh database when switching away from demo credentials.

Keep the demo bound to loopback. For deployment, configure TLS, individual staff credentials, backup and access policies, a tile provider appropriate for the expected traffic, and actual app distribution links. The payment simulator records transactions without moving money. The sample inventory and coordinates need operator verification before launch.

The public website uses [Street view from Laayoune 2011](https://commons.wikimedia.org/wiki/File:Street_view_from_Laayoune_2011.jpg) by Bjørn Christian Tørrissen under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
