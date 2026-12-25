CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE IF NOT EXISTS accounts (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 email text UNIQUE NOT NULL, password_hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('driver','technician','owner','admin')),
 enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS tokens (
 digest text PRIMARY KEY, account integer REFERENCES accounts NOT NULL,
 expires timestamptz NOT NULL DEFAULT now() + interval '12 hours'
);
CREATE TABLE IF NOT EXISTS places (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name text NOT NULL, arabic text NOT NULL, latitude float8 NOT NULL, longitude float8 NOT NULL,
 rate integer NOT NULL CHECK(rate>0), owner integer REFERENCES accounts,
 zone text UNIQUE, capacity integer CHECK(capacity>0),
 CHECK ((owner IS NOT NULL AND zone IS NULL AND capacity IS NULL) OR
 (owner IS NULL AND zone IS NOT NULL AND capacity IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS spaces (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 place integer NOT NULL REFERENCES places, label text NOT NULL, UNIQUE(place,label), UNIQUE(place,id)
);
CREATE TABLE IF NOT EXISTS stays (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver integer NOT NULL REFERENCES accounts,
 place integer NOT NULL REFERENCES places, space integer, plate text NOT NULL,
 starts timestamptz NOT NULL, ends timestamptz NOT NULL, closed timestamptz,
 status text NOT NULL CHECK(status IN ('reserved','active','cancelled','finished')),
 method text NOT NULL CHECK(method IN ('cash','online')),
 amount integer NOT NULL CHECK(amount>0), paid timestamptz,
 CHECK(ends>starts), CHECK(space IS NOT NULL OR method='online'),
 FOREIGN KEY(place,space) REFERENCES spaces(place,id),
 EXCLUDE USING gist (space WITH =, tstzrange(starts,ends,'[)') WITH &&)
 WHERE (status IN ('reserved','active')),
 UNIQUE(id,driver)
);
CREATE UNIQUE INDEX IF NOT EXISTS occupied ON stays(space) WHERE status='active' AND space IS NOT NULL;
CREATE TABLE IF NOT EXISTS inspections (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, technician integer NOT NULL REFERENCES accounts,
 place integer NOT NULL REFERENCES places, plate text NOT NULL, reason text NOT NULL,
 observed timestamptz NOT NULL DEFAULT now(), reviewed timestamptz, reviewer integer REFERENCES accounts
);
CREATE INDEX IF NOT EXISTS plate_lookup ON stays(plate,place,ends);
CREATE OR REPLACE VIEW parking AS
 SELECT s.*, p.owner,p.name,p.arabic,p.zone,p.rate,sp.label,
 CASE WHEN s.status='reserved' AND s.ends<=now() THEN 'expired'
 WHEN s.status='active' AND s.ends<=now() THEN 'overdue' ELSE s.status END AS state,
 (s.status='reserved' AND s.ends>now() AND EXISTS(
 SELECT 1 FROM stays previous WHERE previous.space=s.space AND previous.status='active'
 AND previous.ends<=s.starts)) AS blocked
 FROM stays s JOIN places p ON p.id=s.place LEFT JOIN spaces sp ON sp.id=s.space;
