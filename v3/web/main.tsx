import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ScanLine,
  Building2,
  MapPin,
  ChartNoAxesColumn,
  Car,
  Users,
  ClipboardCheck,
  LogOut,
  Wallet,
  CalendarDays,
  Plus,
  X,
  Search,
  ShieldCheck,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import {
  PanelLeft,
  Sun,
  Moon,
  Download,
  Clock3,
  ParkingSquare,
  Map as MapIcon,
  Inbox,
} from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "./style.css";
import "./modern.css";
document.documentElement.dataset.theme = localStorage.theme || "light";

type Item = Record<string, any>;
const role = location.pathname.slice(1);
const owner = role === "owner";
const ar = localStorage.language === "ar";
const t = (fr: string, arabic: string) => (ar ? arabic : fr);
document.documentElement.lang = t("fr", "ar");
document.documentElement.dir = t("ltr", "rtl");
const locale = t("fr-MA", "ar-MA");
const date = (value: string) =>
  new Date(value).toLocaleString(locale, {
    timeZone: "Africa/Casablanca",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const money = (n: number) => n.toLocaleString(locale) + " MAD";
const name = (p: Item) => (ar ? p.arabic : p.name);
const labels: Record<string, string> = {
  owner: t("Gestionnaire", "المالك"),
  driver: t("Conducteur", "السائق"),
  admin: t("Administration", "الإدارة"),
  technician: t("Agent", "المراقب"),
  active: t("En cours", "نشط"),
  reserved: t("Réservé", "محجوز"),
  free: t("Libre", "متاح"),
  finished: t("Terminé", "منتهٍ"),
  expired: t("Expiré", "منتهي الصلاحية"),
  cancelled: t("Annulé", "ملغى"),
  overdue: t("Dépassement", "تجاوز الوقت"),
  online: t("En ligne · simulation", "عبر الإنترنت · محاكاة"),
  cash: t("Espèces", "نقداً"),
  missing: t("Aucune session", "لا توجد جلسة"),
  zone: t("Zone incorrecte", "منطقة خاطئة"),
  unpaid: t("Non payé", "غير مدفوع"),
  invalid: t(
    "Vérifiez les informations saisies.",
    "تحقق من المعلومات المدخلة.",
  ),
  login: t(
    "Identifiants incorrects ou session expirée.",
    "بيانات خاطئة أو جلسة منتهية.",
  ),
  forbidden: t("Accès refusé.", "الدخول مرفوض."),
  duplicate: t("Cette valeur existe déjà.", "هذه القيمة موجودة بالفعل."),
  state: t(
    "Action indisponible pour cette réservation.",
    "الإجراء غير متاح لهذا الحجز.",
  ),
  taken: t("Place indisponible.", "المكان غير متاح."),
  server: t("Connexion au serveur impossible.", "تعذر الاتصال بالخادم."),
};
const tokenKey = "parksmart:" + role;
async function api(path: string, body?: Item) {
  const result = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (sessionStorage[tokenKey] || ""),
    },
    body: JSON.stringify(body),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error);
  return data;
}
function Header({ logout }: { logout?: () => void }) {
  const [night, setNight] = useState(localStorage.theme === "dark");
  return (
    <header>
      <a className="brand" href="/">
        <img src="/mark.svg" alt="" />
        ParkSmart
      </a>
      <nav>
        <button
          className="outline"
          aria-label={t("Apparence", "المظهر")}
          onClick={() => {
            document.documentElement.dataset.theme = localStorage.theme = night
              ? "light"
              : "dark";
            setNight(!night);
          }}
        >
          {night ? <Sun size={19} /> : <Moon size={19} />}
        </button>
        {!logout && (
          <>
            <a href="/owner">{t("Espace propriétaire", "فضاء المالك")}</a>
            <a href="/admin">{t("Administration", "الإدارة")}</a>
          </>
        )}
        <button
          className="outline"
          onClick={() => {
            localStorage.language = t("ar", "fr");
            location.reload();
          }}
        >
          {t("العربية", "Français")}
        </button>
        {logout && (
          <button
            className="outline"
            onClick={logout}
            aria-label={t("Déconnexion", "تسجيل الخروج")}
          >
            <LogOut size={18} />
          </button>
        )}
      </nav>
    </header>
  );
}
function ParkingMap({
  places,
  select,
}: {
  places: Item[];
  select: (p: Item) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [offline, setOffline] = useState(false);
  const latest = useRef(select);
  latest.current = select;
  const coords = JSON.stringify(
    places.map((p) => [p.id, p.latitude, p.longitude, p.zone, name(p), p.rate]),
  );
  useEffect(() => {
    if (!ref.current || !places.length) return;
    const map = L.map(ref.current, {
      scrollWheelZoom: false,
      attributionControl: true,
      zoomControl: false,
    }).setView([27.1547, -13.1975], 15);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    const layer = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    ).addTo(map);
    let loaded = false;
    const slow = window.setTimeout(() => {
      if (!loaded) setOffline(true);
    }, 4500);
    layer.on("tileload", () => {
      loaded = true;
      setOffline(false);
    });
    layer.on("tileerror", () => {
      if (!loaded) setOffline(true);
    });
    const bounds = L.latLngBounds([]);
    for (const p of places) {
      const pos = L.latLng(p.latitude, p.longitude);
      bounds.extend(pos);
      const pin = L.divIcon({
        className: p.zone ? "pin street" : "pin",
        html: p.zone ? "Z" + p.zone : "P",
        iconSize: [38, 38],
      });
      const caption = document.createElement("strong");
      caption.textContent = name(p) + " · " + p.rate + " MAD/h";
      L.marker(pos, { icon: pin, title: name(p) })
        .addTo(map)
        .bindTooltip(caption)
        .on("click", () => latest.current(p));
    }
    map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16 });
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(ref.current);
    return () => {
      clearTimeout(slow);
      resize.disconnect();
      map.remove();
    };
  }, [coords]);
  return (
    <div className="mapframe">
      <div ref={ref} className="map" dir="ltr" />
      {offline && (
        <small>
          {t(
            "Carte en attente · repères actifs",
            "بانتظار الخريطة · العلامات متاحة",
          )}
        </small>
      )}
    </div>
  );
}
function Preview() {
  const [street, change] = useState(false);
  const [hours, duration] = useState(2);
  return (
    <section className="demo" id="guide">
      <div>
        <small>{t("Démonstration", "عرض توضيحي")}</small>
        <h2>{t("Un parking ou une rue ?", "موقف أم شارع؟")}</h2>
        <div className="switch">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              aria-pressed={street === value}
              onClick={() => change(value)}
            >
              {value
                ? t("Dans la rue", "في الشارع")
                : t("Parking privé", "موقف خاص")}
            </button>
          ))}
        </div>
        <p>
          {street
            ? t(
                "Une fois garé, scannez le panneau ou saisissez le numéro de zone. Confirmez la durée et le paiement simulé.",
                "بعد الركن، امسح اللوحة أو أدخل رقم المنطقة ثم أكّد المدة والدفع التجريبي.",
              )
            : t(
                "Réservez une place numérotée et montrez votre QR à l’entrée. Réglez en espèces à la sortie ou en ligne en mode simulation.",
                "احجز مكاناً مرقماً واعرض رمز الحجز عند الدخول. ادفع نقداً عند الخروج أو باستخدام الدفع التجريبي.",
              )}
        </p>
      </div>
      <div className="ticket">
        <small>
          <MapPin size={17} />
          {street
            ? t("Zone 12 · Avenue de La Mecque", "المنطقة 12 · شارع مكة")
            : t("Parking Al Massira · B12", "موقف المسيرة · B12")}
        </small>
        <div className="fare">
          <bdi>{hours * (street ? 3 : 8)} MAD</bdi>
          <span>{hours} h</span>
        </div>
        <input
          type="range"
          aria-label={t("Durée en heures", "المدة بالساعات")}
          min={1}
          max={8}
          value={hours}
          onChange={(e) => duration(Number(e.target.value))}
        />
        <small>
          {t("Tarif indicatif", "سعر توضيحي")} · {street ? 3 : 8} MAD/h
        </small>
      </div>
    </section>
  );
}
function Analytics({ payments, stays }: { payments: Item[]; stays: Item[] }) {
  const [period, setPeriod] = useState(7);
  const [metric, setMetric] = useState("revenue");
  const revenue = metric === "revenue";
  const day = (d: Date) =>
    d.toLocaleDateString("sv-SE", { timeZone: "Africa/Casablanca" });
  const series = Array.from({ length: period }, (_, i) => {
    const date = new Date(Date.now() - (period - i - 1) * 86400000);
    const list = (revenue ? payments : stays).filter(
      (s) =>
        day(new Date(revenue ? s.paid : s.starts)) === day(date) &&
        s.state !== "cancelled",
    );
    return {
      label: date.toLocaleDateString(locale, {
        day: "numeric",
        month: "short",
        timeZone: "Africa/Casablanca",
      }),
      value: revenue ? list.reduce((n, s) => n + s.amount, 0) : list.length,
    };
  });
  const max = Math.max(1, ...series.map((d) => d.value));
  const sum = series.reduce((n, d) => n + d.value, 0);
  return (
    <article className="analytics">
      <div className="heading">
        <select
          aria-label={t("Indicateur", "المؤشر")}
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          <option value="revenue">{t("Encaissements", "المقبوضات")}</option>
          <option value="visits">{t("Sessions", "الجلسات")}</option>
        </select>
        <select
          aria-label={t("Période", "الفترة")}
          value={period}
          onChange={(e) => setPeriod(Number(e.target.value))}
        >
          {[7, 30].map((n) => (
            <option key={n} value={n}>
              {n} {t("jours", "أيام")}
            </option>
          ))}
        </select>
      </div>
      <strong>{revenue ? money(sum) : sum}</strong>
      <div className="bars">
        {series.map((d, i) => (
          <div
            key={i}
            tabIndex={0}
            data-point={d.label + " · " + (revenue ? money(d.value) : d.value)}
          >
            <i style={{ height: Math.max(2, (100 * d.value) / max) + "%" }} />
            <span>{period === 7 || i % 6 === 0 ? d.label : ""}</span>
          </div>
        ))}
        {!sum && (
          <p>
            {t(
              "Aucune activité sur cette période",
              "لا يوجد نشاط في هذه الفترة",
            )}
          </p>
        )}
      </div>
    </article>
  );
}
function Timeline({ stays }: { stays: Item[] }) {
  const [offset, setOffset] = useState(0);
  const from = new Date();
  from.setMinutes(0, 0, 0);
  from.setHours(from.getHours() + offset);
  const unit = 3600000;
  const rows = stays.filter(
    (s) =>
      s.space &&
      s.state !== "cancelled" &&
      Date.parse(s.starts) < +from + unit * 6 &&
      Date.parse(s.ends) > +from,
  );
  return (
    <article className="timeline">
      <div className="heading">
        <h2>{t("Planning", "جدول الحجوزات")}</h2>
        <button className="outline" onClick={() => setOffset(offset - 6)}>
          −6 h
        </button>
        <button className="outline" onClick={() => setOffset(offset + 6)}>
          +6 h
        </button>
      </div>
      <small>{date(from.toISOString())}</small>
      <div dir="ltr" className="hours">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i}>{(from.getHours() + i) % 24}h</span>
        ))}
      </div>
      {rows.map((s) => {
        const start = Math.max(0, (Date.parse(s.starts) - +from) / unit);
        const end = Math.min(6, (Date.parse(s.ends) - +from) / unit);
        return (
          <div className="track" dir="ltr" key={s.id}>
            <div
              title={s.plate}
              style={{
                marginLeft: (start * 100) / 6 + "%",
                width: ((end - start) * 100) / 6 + "%",
              }}
            >
              {s.label} · {s.plate}
            </div>
          </div>
        );
      })}
      {!rows.length && (
        <p>
          {t(
            "Aucune réservation sur ce créneau",
            "لا توجد حجوزات في هذه الفترة",
          )}
        </p>
      )}
    </article>
  );
}
function Public() {
  const [links, setLinks] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch("/apps")
      .then((r) => r.json())
      .then(setLinks)
      .catch(() => setLinks({}));
  }, []);
  return (
    <>
      <Header />
      <main className="public">
        <section className="hero">
          <div>
            <small>
              <MapPin size={17} />
              {t("Laâyoune, Maroc", "العيون، المغرب")}
            </small>
            <h1>
              {t("Garez-vous", "اركن سيارتك")}
              <br />
              <em>{t("en toute sérénité.", "بكل راحة.")}</em>
            </h1>
            <p>
              {t(
                "Trouvez une place à Laâyoune, réservez votre parking ou démarrez une session dans la rue.",
                "اعثر على مكان في العيون واحجز موقفاً أو ابدأ جلسة في الشارع.",
              )}
            </p>
            <div className="calls">
              {links.driver && (
                <a className="action" href={links.driver}>
                  <Download size={20} />
                  {t("Télécharger sur Android", "تحميل لأندرويد")}
                </a>
              )}
              <a href="#guide">{t("Essayer la démo", "جرّب العرض")} ↓</a>
            </div>
          </div>
          <figure>
            <img
              src="/laayoune.jpg"
              alt={t("Avenue de La Mecque", "شارع مكة")}
            />
            <div className="floatcard" aria-hidden="true">
              <span>
                <ParkingSquare />
              </span>
              <div>
                <b>{t("Parking Al Massira", "موقف المسيرة")}</b>
                <small>{t("Exemple · 8 MAD/h", "مثال · 8 دراهم/ساعة")}</small>
              </div>
              <ArrowUpRight />
            </div>
            <figcaption>
              <a href="https://commons.wikimedia.org/wiki/File:Street_view_from_Laayoune_2011.jpg">
                Bjørn Christian Tørrissen
              </a>{" "}
              ·{" "}
              <a href="https://creativecommons.org/licenses/by-sa/3.0/">
                CC BY-SA 3.0
              </a>
            </figcaption>
          </figure>
        </section>
        <Preview />
        <footer>
          {links.driver && (
            <a href={links.driver}>
              {t("Application conducteur", "تطبيق السائق")}{" "}
              <ArrowUpRight size={17} />
            </a>
          )}
          {links.technician && (
            <a href={links.technician}>
              {t("Application agent", "تطبيق المراقب")}{" "}
              <ArrowUpRight size={17} />
            </a>
          )}
          <a href="/owner">
            {t("Gérer mon parking", "إدارة موقفي")} <ArrowUpRight size={17} />
          </a>
          <a href="/admin">
            {t("Accès administrateur", "دخول المسؤول")}{" "}
            <ArrowUpRight size={17} />
          </a>
        </footer>
      </main>
    </>
  );
}
function Login({ done }: { done: () => void }) {
  const [error, setError] = useState(""),
    [demo, setDemo] = useState(false);
  useEffect(() => {
    fetch("/api-demo")
      .then((r) => r.json())
      .then((x) => setDemo(x.demo))
      .catch(() => setError(labels.server));
  }, []);
  return (
    <>
      <Header />
      <main className="login">
        <div className="panel-photo">
          <small>
            <MapPin />
            Laâyoune
          </small>
          <h1>
            {owner
              ? t("Votre parking en direct.", "موقفك لحظة بلحظة.")
              : t("La ville en un coup d’œil.", "المدينة في لمحة.")}
          </h1>
          <a href="https://commons.wikimedia.org/wiki/File:Street_view_from_Laayoune_2011.jpg">
            Bjørn Christian Tørrissen · CC BY-SA 3.0
          </a>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const session = await api("login", {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                role,
              });
              if (session.role !== role) {
                throw new Error("forbidden");
              }
              sessionStorage[tokenKey] = session.token;
              done();
            } catch (e) {
              setError(labels[(e as Error).message] || labels.server);
            }
          }}
        >
          <img className="loginmark" src="/mark.svg" alt="ParkSmart" />
          <h2>{labels[role]}</h2>
          <label>
            {t("Adresse e-mail", "البريد الإلكتروني")}
            <input
              name="email"
              type="email"
              required
              dir="ltr"
              autoComplete="username"
            />
          </label>
          <label>
            {t("Mot de passe", "كلمة المرور")}
            <input
              name="password"
              type="password"
              required
              dir="ltr"
              autoComplete="current-password"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button>{t("Se connecter", "تسجيل الدخول")}</button>
          {demo && (
            <button
              type="button"
              className="outline"
              onClick={(e) => {
                const form = e.currentTarget.form!;
                form.email.value = role + "@park.test";
                form.password.value = "ParkDemo26";
                form.requestSubmit();
              }}
            >
              {t("Accéder à la démo", "الدخول إلى النسخة التجريبية")}
            </button>
          )}
        </form>
      </main>
    </>
  );
}
function Sign({ place }: { place: Item }) {
  const code = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    import("@zxing/browser").then(({ BrowserQRCodeSvgWriter }) => {
      if (live && code.current)
        new BrowserQRCodeSvgWriter().writeToDom(
          code.current,
          "parksmart:zone:" + place.zone,
          250,
          250,
        );
    });
    return () => {
      live = false;
    };
  }, [place.zone]);
  return (
    <section className="sign">
      <strong>ParkSmart</strong>
      <h2>{name(place)}</h2>
      <div ref={code} />
      <h2>
        {t("Zone", "المنطقة")} {place.zone}
      </h2>
      <button type="button" onClick={() => window.print()}>
        {t("Imprimer", "طباعة")}
      </button>
    </section>
  );
}
function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    import("@zxing/browser")
      .then(({ BrowserQRCodeReader }) => {
        if (!live || !video.current) return;
        return new BrowserQRCodeReader().decodeFromVideoDevice(
          undefined,
          video.current,
          (result) => {
            if (result && live) {
              live = false;
              stop?.();
              onCode(result.getText());
            }
          },
        );
      })
      .then((c) => {
        if (!c) return;
        stop = () => c.stop();
        if (!live) stop();
      })
      .catch(() => setError(true));
    return () => {
      live = false;
      stop?.();
    };
  }, []);
  return error ? (
    <p>
      {t(
        "Caméra indisponible. Recherchez la plaque.",
        "الكاميرا غير متاحة. ابحث عن لوحة السيارة.",
      )}
    </p>
  ) : (
    <video ref={video} muted playsInline />
  );
}
const tabs = [
  ["overview", t("Vue d’ensemble", "نظرة عامة"), ChartNoAxesColumn],
  ["stays", t("Réservations et sessions", "الحجوزات والجلسات"), CalendarDays],
  ["places", t("Parkings et places", "المواقف والأماكن"), Building2],
  ["payments", t("Paiements", "المدفوعات"), Wallet],
  ...(owner
    ? []
    : ([
        ["inspections", t("Contrôles", "المراقبة"), ClipboardCheck],
        ["accounts", t("Comptes", "الحسابات"), Users],
      ] as const)),
] as const;
const status = (s: string) => (
  <span className={"status " + s}>{labels[s]}</span>
);
function Dashboard() {
  const keyName = "view:" + role;
  const saved = JSON.parse(sessionStorage[keyName] || "{}");
  const [slotId, setSlotId] = useState<number | null>(saved.slotId ?? null);
  const [fold, setFold] = useState(false),
    [ready, setReady] = useState(false),
    [search, setSearch] = useState<string>(saved.search || ""),
    [focus, setFocus] = useState<Item | null>(null);
  const [tab, setTab] = useState<string>(saved.tab || "overview"),
    [data, setData] = useState<Record<string, Item[]>>({
      places: [],
      spaces: [],
      stays: [],
      inspections: [],
      accounts: [],
    });
  const [query, setQuery] = useState<string>(saved.query || ""),
    [filter, setFilter] = useState<string>(saved.filter || ""),
    [dialog, setDialog] = useState(""),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<Item>({}),
    [choices, setChoices] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    sessionStorage[keyName] = JSON.stringify({
      tab,
      filter,
      query,
      search,
      slotId,
    });
  }, [tab, filter, query, search, slotId]);
  const logout = async () => {
    sessionStorage.removeItem(keyName);
    try {
      await api("logout", {});
    } finally {
      sessionStorage.removeItem(tokenKey);
      location.reload();
    }
  };
  const fail = (error: Error) => {
    if (error.message === "login") {
      sessionStorage.removeItem(tokenKey);
      location.reload();
    }
    setError(labels[error.message] || labels.server);
  };
  const refresh = async () => {
    try {
      const keys = [
        "places",
        "spaces",
        "stays",
        ...(owner ? [] : ["accounts", "inspections"]),
      ];
      const result = await Promise.all(keys.map((k) => api(k)));
      setReady(true);
      setData(Object.fromEntries(keys.map((k, i) => [k, result[i]])));
    } catch (e) {
      fail(e as Error);
    }
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
  }, []);
  const send = async (path: string, body: Item) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(path, body);
      setDialog("");
      await refresh();
    } catch (e) {
      fail(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const open = (kind: string, item: Item = {}) => {
    setError("");
    setSelected(item);
    setDialog(kind);
  };
  const { places, spaces, stays, accounts, inspections } = data;
  const filtered = stays.filter(
    (s) =>
      (!filter || String(s.place) === filter) &&
      (!slotId || s.space === slotId) &&
      [s.plate, s.label, s.id, name(s)].some((x) =>
        String(x || "")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
  );
  const alerts = stays.filter(
    (s) =>
      s.state === "overdue" ||
      (s.blocked && Date.parse(s.starts) <= Date.now()),
  );
  const payments = stays.filter(
    (s) => s.paid && s.state !== "cancelled" && s.state !== "expired",
  );
  const total = (method?: string) =>
    payments
      .filter((s) => !method || s.method === method)
      .reduce((sum, s) => sum + s.amount, 0);
  const stats = [
    [
      Car,
      t("En stationnement", "سيارات مركونة"),
      stays.filter((s) => s.state === "active" || s.state === "overdue").length,
    ],
    [
      CalendarDays,
      t("Réservations", "الحجوزات"),
      stays.filter((s) => s.state === "reserved").length,
    ],
    [Wallet, t("Encaissements", "المقبوضات"), money(total())],
    [
      ClipboardCheck,
      owner ? t("Alertes", "التنبيهات") : t("À vérifier", "بانتظار المراجعة"),
      owner ? alerts.length : inspections.filter((i) => !i.reviewed).length,
    ],
  ] as const;
  const matches = (item: Item) =>
    Object.values(item).some((value) =>
      String(value ?? "")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
    );
  const table = (
    items: Item[],
    head: string[],
    row: (s: Item) => React.ReactNode[],
  ) => (
    <section className="table">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.filter(matches).map((s) => (
            <tr key={s.id}>
              {row(s).map((x, i) => (
                <td key={i} data-title={head[i]}>
                  {x}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!items.some(matches) && (
        <p className="empty">
          <Inbox size={30} />
          {t("Aucun résultat", "لا توجد نتائج")}
        </p>
      )}
    </section>
  );
  const placeName = t("Emplacement", "الموقع"),
    plate = t("Immatriculation", "رقم اللوحة"),
    state = t("État", "الحالة"),
    payment = t("Paiement", "الدفع");
  const bookingTable = (items: Item[]) =>
    table(
      items,
      [plate, placeName, t("Créneau", "الوقت"), state, payment, ""],
      (s) => [
        <>
          <bdi dir="ltr">{s.plate}</bdi>
          {s.contact && (
            <>
              <br />
              <a href={"mailto:" + s.contact}>{t("Contacter", "تواصل")}</a>
            </>
          )}
        </>,
        <>
          {name(s)} <strong>{s.label || s.zone}</strong>
        </>,
        <>
          {date(s.starts)}
          <br />
          {date(s.ends)}
        </>,
        s.blocked && Date.parse(s.starts) <= Date.now() ? (
          <span className="status overdue">
            {t("Place occupée", "المكان مشغول")}
          </span>
        ) : (
          status(s.state)
        ),
        <>
          {money(s.amount)}
          <br />
          {s.paid ? labels[s.method] : t("À régler", "بانتظار الدفع")}
        </>,
        owner &&
        s.state === "reserved" &&
        Date.parse(s.starts) <= Date.now() ? (
          s.blocked ? (
            <button
              onClick={async () => {
                try {
                  setChoices(await api("alternatives?id=" + s.id));
                  open("move", s);
                } catch (e) {
                  fail(e as Error);
                }
              }}
            >
              {t("Réaffecter", "تغيير المكان")}
            </button>
          ) : (
            <button onClick={() => send("checkin", { id: s.id })}>
              {t("Entrée", "دخول")}
            </button>
          )
        ) : owner && s.status === "active" ? (
          <button onClick={() => open("checkout", s)}>
            {t("Sortie", "خروج")}
          </button>
        ) : null,
      ],
    );
  const fields = (
    key: string,
    title: string,
    type = "text",
    value?: string,
  ) => (
    <label>
      {title}
      <input
        name={key}
        required
        type={type}
        defaultValue={value}
        step={type === "number" ? "any" : undefined}
        min={key === "capacity" || key === "rate" ? 1 : undefined}
        minLength={key === "password" ? 8 : undefined}
      />
    </label>
  );
  const [zone, setZone] = useState(false);
  return (
    <>
      <Header logout={logout} />
      <div className={"workspace" + (fold ? " folded" : "")}>
        <aside>
          <div className="rail">
            <small>{labels[role]}</small>
            <button
              className="fold"
              onClick={() => setFold(!fold)}
              aria-label={t("Menu", "القائمة")}
            >
              <PanelLeft size={20} />
            </button>
          </div>
          {tabs.map(([key, label, Icon]) => (
            <button
              key={key}
              title={String(label)}
              aria-label={String(label)}
              className={tab === key ? "selected" : ""}
              onClick={() => {
                setTab(key);
                setSlotId(null);
                setSearch("");
                setFocus(null);
                setQuery("");
                setFilter("");
                setError("");
              }}
            >
              <Icon size={20} />
              <span>{label}</span>
            </button>
          ))}
        </aside>
        <main className="dashboard">
          <small className="eyebrow">
            <MapPin size={15} /> {t("Laâyoune", "العيون")} / {labels[role]}
          </small>
          <div className="heading">
            <h1>{tabs.find((x) => x[0] === tab)?.[1]}</h1>
            <button
              className="outline"
              onClick={refresh}
              aria-label={t("Actualiser", "تحديث")}
            >
              <RefreshCw size={17} />
            </button>
            {owner && (
              <button onClick={() => open("scan")}>
                <ScanLine size={19} />
                {t("Scanner un QR", "مسح الرمز")}
              </button>
            )}
            {["accounts", "places"].includes(tab) && (
              <button
                onClick={() => {
                  setZone(false);
                  open(tab);
                }}
              >
                <Plus size={17} />
                {t("Ajouter", "إضافة")}
              </button>
            )}
          </div>
          {error && !dialog && <p role="alert">{error}</p>}
          {!ready && !error && <progress />}
          {["payments", "inspections", "accounts", "places"].includes(tab) && (
            <section className="filters">
              <Search size={18} />
              <input
                placeholder={t("Rechercher…", "بحث…")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </section>
          )}
          {tab === "overview" && (
            <>
              <section className="stats">
                {stats.map(([Icon, label, value]) => (
                  <article key={label}>
                    <Icon size={21} />
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </article>
                ))}
              </section>
              <div className="insights">
                <article className="city">
                  <div className="heading">
                    <h2>{t("Plan des parkings", "خريطة المواقف")}</h2>
                    <span className="live">
                      {places.length} {t("sites", "مواقع")}
                    </span>
                  </div>
                  <ParkingMap places={places} select={setFocus} />
                  {focus && (
                    <button
                      className="mapdetail"
                      onClick={() => {
                        setSearch(name(focus));
                        setTab("places");
                      }}
                    >
                      {name(focus)} · {money(focus.rate)}/h{" "}
                      <ArrowUpRight size={16} />
                    </button>
                  )}
                </article>
                <Analytics payments={payments} stays={stays} />
              </div>
              {alerts.length > 0 && (
                <>
                  <h2>{t("Interventions nécessaires", "تدخل مطلوب")}</h2>
                  {bookingTable(alerts)}
                </>
              )}
              <h2>{t("Dernières sessions", "آخر الجلسات")}</h2>
              {bookingTable(stays.slice(0, 6))}
            </>
          )}
          {tab === "stays" && (
            <>
              <section className="filters">
                <Search size={18} />
                <input
                  value={query}
                  placeholder={t(
                    "Plaque, place ou réservation",
                    "لوحة أو مكان أو حجز",
                  )}
                  onChange={(e) => {
                    setSlotId(null);
                    setQuery(e.target.value);
                  }}
                />
                <select
                  value={filter}
                  onChange={(e) => {
                    if (slotId) setQuery("");
                    setSlotId(null);
                    setFilter(e.target.value);
                  }}
                >
                  <option value="">{t("Tous les lieux", "كل المواقع")}</option>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {name(p)}
                    </option>
                  ))}
                </select>
              </section>
              <Timeline stays={filtered} />
              {bookingTable(filtered)}
            </>
          )}
          {tab === "places" &&
            places.filter(matches).map((p) => (
              <article key={p.id} className="place">
                <div className="heading">
                  <h2>{name(p)}</h2>
                  <span>
                    {money(p.rate)} / {t("h", "س")}
                  </span>
                  {p.zone && (
                    <button className="outline" onClick={() => open("sign", p)}>
                      <ScanLine size={18} />
                      {t("Panneau QR", "لوحة الرمز")}
                    </button>
                  )}
                  {!p.zone && (
                    <button
                      className="outline"
                      onClick={() => open("spaces", p)}
                    >
                      <Plus size={16} />
                      {t("Place", "مكان")}
                    </button>
                  )}
                </div>
                {p.zone ? (
                  <p>
                    {t("Zone", "المنطقة")} {p.zone} ·{" "}
                    {t("Disponibilité estimée", "التوفر التقريبي")} {p.estimate}
                    /{p.capacity}
                  </p>
                ) : (
                  <div className="grid">
                    {spaces
                      .filter((s) => s.place === p.id)
                      .map((s) => (
                        <button
                          key={s.id}
                          className="slot"
                          onClick={() => {
                            setFilter(String(p.id));
                            setSearch("");
                            setQuery(s.label);
                            setSlotId(s.id);
                            setTab("stays");
                          }}
                        >
                          <strong>{s.label}</strong>
                          {status(s.state || "free")}
                          <bdi>{s.plate}</bdi>
                        </button>
                      ))}
                  </div>
                )}
              </article>
            ))}
          {tab === "payments" && (
            <>
              <Analytics payments={payments} stays={stays} />
              <h2>
                {t("Espèces", "نقداً")} {money(total("cash"))} ·{" "}
                {t("Simulation", "محاكاة")} {money(total("online"))}
              </h2>
              {table(
                stays,
                [plate, placeName, payment, t("Montant", "المبلغ"), state],
                (s) => [
                  s.plate,
                  name(s),
                  labels[s.method],
                  money(s.amount),
                  s.state === "cancelled" || s.state === "expired"
                    ? status(s.state)
                    : s.paid
                      ? date(s.paid)
                      : t("En attente", "قيد الانتظار"),
                ],
              )}
            </>
          )}
          {tab === "inspections" &&
            table(
              inspections,
              [
                plate,
                placeName,
                t("Motif", "السبب"),
                t("Date", "التاريخ"),
                state,
              ],
              (s) => [
                s.plate,
                name(s) + " · " + s.zone,
                labels[s.reason],
                date(s.observed),
                s.reviewed ? (
                  date(s.reviewed)
                ) : (
                  <button onClick={() => send("review", { id: s.id })}>
                    {t("Marquer comme vérifié", "تمت المراجعة")}
                  </button>
                ),
              ],
            )}
          {tab === "accounts" &&
            table(accounts, ["Email", t("Rôle", "الدور"), state, ""], (s) => [
              s.email,
              labels[s.role],
              s.enabled ? t("Actif", "نشط") : t("Désactivé", "معطل"),
              <button
                className="outline"
                onClick={() => send("toggle", { id: s.id })}
              >
                {s.enabled ? t("Désactiver", "تعطيل") : t("Activer", "تفعيل")}
              </button>,
            ])}
          {dialog && (
            <div className="overlay">
              <form
                role="dialog"
                aria-modal="true"
                onKeyDown={(e) => {
                  if (e.key === "Escape") setDialog("");
                }}
                onSubmit={(e) => {
                  e.preventDefault();
                  send(dialog, {
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                    id: selected.id,
                    place: selected.id,
                    cash: dialog === "checkout",
                  });
                }}
              >
                <button
                  type="button"
                  className="close outline"
                  aria-label={t("Fermer", "إغلاق")}
                  onClick={() => setDialog("")}
                >
                  <X size={18} />
                </button>
                {["places", "accounts", "spaces"].includes(dialog) && (
                  <h2>
                    {dialog === "spaces"
                      ? t("Ajouter une place", "إضافة مكان")
                      : tabs.find((x) => x[0] === dialog)?.[1]}
                  </h2>
                )}
                {dialog === "sign" ? (
                  <Sign place={selected} />
                ) : dialog === "scan" ? (
                  <>
                    <h2>{t("QR de réservation", "رمز الحجز")}</h2>
                    <Scanner onCode={(code) => send("checkin", { id: code })} />
                    <button
                      type="button"
                      onClick={() => {
                        setDialog("");
                        setTab("stays");
                      }}
                    >
                      {t("Rechercher une plaque", "البحث عن لوحة")}
                    </button>
                  </>
                ) : (
                  <>
                    {dialog === "checkout" && (
                      <>
                        <h2>
                          {selected.plate} · {selected.label}
                        </h2>
                        <p>
                          {selected.paid
                            ? t("Paiement enregistré", "تم تسجيل الدفع")
                            : t(
                                "Confirmer la réception en espèces",
                                "تأكيد استلام النقد",
                              )}{" "}
                          · {money(selected.amount)}
                        </p>
                      </>
                    )}
                    {dialog === "move" && (
                      <>
                        <h2>{t("Changer de place", "تغيير المكان")}</h2>
                        {choices.length ? (
                          <select name="space">
                            {choices.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p>
                            {t(
                              "Aucune place disponible. Prévenez le conducteur.",
                              "لا مكان متاح. أبلغ السائق.",
                            )}
                          </p>
                        )}
                      </>
                    )}
                    {dialog === "accounts" && (
                      <>
                        {fields("email", "Email", "email")}
                        {fields(
                          "password",
                          t("Mot de passe", "كلمة المرور"),
                          "password",
                        )}
                        <select name="role">
                          {["driver", "owner", "technician", "admin"].map(
                            (r) => (
                              <option key={r} value={r}>
                                {labels[r]}
                              </option>
                            ),
                          )}
                        </select>
                      </>
                    )}
                    {dialog === "spaces" &&
                      fields("label", t("Numéro de place", "رقم المكان"))}
                    {dialog === "places" && (
                      <>
                        {!owner && (
                          <select
                            onChange={(e) =>
                              setZone(e.target.value === "street")
                            }
                          >
                            <option value="private">
                              {t("Parking", "موقف")}
                            </option>
                            <option value="street">{t("Rue", "شارع")}</option>
                          </select>
                        )}
                        {fields("name", t("Nom français", "الاسم بالفرنسية"))}
                        {fields("arabic", t("Nom arabe", "الاسم بالعربية"))}
                        {zone
                          ? fields("zone", t("Numéro de zone", "رقم المنطقة"))
                          : !owner && (
                              <select name="owner" required>
                                <option value="">{labels.owner}</option>
                                {accounts
                                  .filter(
                                    (a) => a.role === "owner" && a.enabled,
                                  )
                                  .map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {a.email}
                                    </option>
                                  ))}
                              </select>
                            )}
                        {fields(
                          "capacity",
                          t("Nombre de places", "عدد الأماكن"),
                          "number",
                        )}
                        {fields(
                          "rate",
                          t("MAD par heure", "درهم للساعة"),
                          "number",
                        )}
                        {fields(
                          "latitude",
                          t("Latitude", "خط العرض"),
                          "number",
                          "27.1547",
                        )}
                        {fields(
                          "longitude",
                          t("Longitude", "خط الطول"),
                          "number",
                          "-13.1975",
                        )}
                      </>
                    )}
                    <button
                      disabled={busy || (dialog === "move" && !choices.length)}
                    >
                      {t("Confirmer", "تأكيد")}
                    </button>
                  </>
                )}
                {error && <p role="alert">{error}</p>}
              </form>
            </div>
          )}
        </main>
      </div>
    </>
  );
}
function App() {
  const [logged, setLogged] = useState(!!sessionStorage[tokenKey]);
  return !["admin", "owner"].includes(role) ? (
    <Public />
  ) : logged ? (
    <Dashboard />
  ) : (
    <Login done={() => setLogged(true)} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
