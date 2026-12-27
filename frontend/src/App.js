import React, { useEffect, useRef, useCallback, useState } from "react";
import {
  MapPin,
  ChevronDown,
  UserRound,
  ShoppingBag,
  Sparkles,
  ArrowUp,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Plus,
  Minus,
  Leaf,
  Clock3,
  ShieldCheck,
  ArrowUpRight,
  SlidersHorizontal,
  X,
  History,
  MessageCirclePlus,
  BookOpen,
  Store,
  Search,
  ArrowLeft,
  Flame,
  IceCreamBowl,
  Soup,
  Check,
  Terminal,
} from "lucide-react";
import "./App.css";
const diets = {
  veg: "Vegetarian",
  nonveg: "Non-veg",
  jain: "Jain",
  eggetarian: "Eggetarian",
};
const initial = {
  diet: "veg",
  city: "Bengaluru",
  budget: 500,
  address: "City centre",
  allergens: [],
};
const prompts = [
  [
    Flame,
    "Something spicy",
    "Under ₹300, within 30 min",
    "Something spicy under ₹300 in 30 minutes",
  ],
  [Soup, "South Indian", "Find me a crispy dosa", "Find me a dosa"],
  [Leaf, "Light & fresh", "A salad for lunch", "A salad for lunch"],
  [IceCreamBowl, "Sweet tooth", "Dessert under ₹250", "A dessert under ₹250"],
];
function request(path, body, method, signal) {
  const verb = (method ?? (body == null ? "GET" : "POST")).toUpperCase();
  const options = {
    method: verb,
    headers: { Authorization: "Bearer " + sessionStorage.twiggy },
    signal,
  };
  if (verb !== "GET" && verb !== "HEAD" && body != null) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  return fetch("/api/" + path, options);
}
async function api(path, body, method) {
  const r = await request(path, body, method);
  const data = await r.json();
  if (!r.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : data.detail?.[0]?.msg || "Check your details",
    );
  return data;
}
async function lines(path, body, cb, signal) {
  const r = await request(path, body, undefined, signal);
  if (!r.ok) throw Error("Please sign in again.");
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunks = (pending + value).split("\n");
    pending = chunks.pop();
    chunks.filter(Boolean).forEach(cb);
  }
}
function Genie() {
  return (
    <svg className="genie" viewBox="0 0 174 118" aria-hidden="true">
      <ellipse cx="86" cy="108" rx="37" ry="5" fill="#ffdfcd" />
      <g
        stroke="#462517"
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          d="M50 56C33 44 49 25 64 32Q77 5 99 28C122 18 136 41 121 56"
          fill="#fff7df"
        />
        <path d="M110 59L135 12M118 62L153 22" strokeWidth="5" />
        <path d="M46 55Q74 29 109 45L124 59" fill="#ffbc49" />
        <path
          d="M33 54H139Q136 84 107 93L104 99H69L65 93Q38 85 33 54Z"
          fill="#ff6634"
        />
        <rect x="29" y="49" width="114" height="10" rx="5" fill="#ff8755" />
        <path d="M69 70v4m33-4v4m-22 2q6 9 13 0" fill="none" strokeWidth="4" />
        <path d="M58 77h5m46 0h5" stroke="#ffb598" strokeWidth="5" />
        <path
          d="M24 18Q25 29 35 30Q25 31 24 42Q23 31 13 30Q23 29 24 18ZM150 68Q151 79 161 80Q151 81 150 92Q149 81 139 80Q149 79 150 68Z"
          fill="#ffd65d"
          strokeWidth="2"
        />
      </g>
    </svg>
  );
}
function Bag() {
  return (
    <svg width="112" viewBox="0 0 128 120">
      <ellipse cx="64" cy="107" rx="43" ry="5" fill="#f3e9e0" />
      <g
        stroke="#c58257"
        strokeWidth="2.4"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M50 45V31a15 15 0 0 1 30 0v14" />
        <path fill="#ffecdb" d="M33 37H94L101 100H26Z" />
        <path fill="#ffd1ae" d="M82 37L90 92L101 100L94 37Z" />
        <path d="M45 49q5 34 28 0M47 78v2m20-2v2m-14 3q4 5 8 0M13 48l7 5m87-22 6-8m-3 21 9-3" />
      </g>
    </svg>
  );
}
function AddressFields({ address, prefix = "", cities }) {
  const field = (key, label, example, maxLength) => (
    <label>
      {label}
      <input
        name={prefix + key}
        maxLength={maxLength}
        placeholder={example}
        defaultValue={
          address[key] ||
          (key === "building" &&
          !address.street &&
          !address.area &&
          address.address !== "City centre"
            ? address.address
            : "") ||
          ""
        }
      />
    </label>
  );
  return (
    <div className="address-fields">
      <div className="address-row">
        {field("building", "Building no.", "e.g. 42B", 60)}
        {field("floor", "Floor", "e.g. 3", 24)}
      </div>
      {field("street", "Street", "e.g. 12th Main Road", 72)}
      {field("area", "Area", "e.g. Indiranagar", 60)}
      <label>
        City
        <select name={prefix + "city"} defaultValue={address.city}>
          {cities.map((city) => (
            <option key={city}>{city}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function Addresses({ profile, cities }) {
  const [second, setSecond] = useState(Boolean(profile.secondary_address));
  const [active, setActive] = useState(profile.active_address || "primary");
  return (
    <>
      <fieldset>
        <legend>Primary address</legend>
        <AddressFields
          address={profile.primary_address || profile}
          cities={cities}
        />
      </fieldset>
      {second ? (
        <fieldset>
          <legend>Secondary address</legend>
          <AddressFields
            address={profile.secondary_address || { city: profile.city }}
            cities={cities}
            prefix="secondary_"
          />
          <button
            type="button"
            className="address-action"
            onClick={() => {
              setSecond(false);
              setActive("primary");
            }}
          >
            Remove secondary address
          </button>
        </fieldset>
      ) : (
        <button
          type="button"
          className="address-action"
          onClick={() => setSecond(true)}
        >
          <Plus /> Add secondary address
        </button>
      )}
      <label>
        Deliver to
        <select
          name="active_address"
          value={active}
          onChange={(e) => setActive(e.target.value)}
        >
          <option value="primary">Primary address</option>
          {second && <option value="secondary">Secondary address</option>}
        </select>
      </label>
    </>
  );
}

function AllergenPicker({ options, initialValues }) {
  const [selected, setSelected] = useState(initialValues);
  const remaining = options.filter((value) => !selected.includes(value));
  const label = (value) =>
    value === "tree_nut"
      ? "Tree nuts"
      : value[0].toUpperCase() + value.slice(1);
  return (
    <div className="allergen-picker">
      <label htmlFor="allergen-picker">Allergens</label>
      <select
        id="allergen-picker"
        value=""
        disabled={!remaining.length}
        onChange={(event) => {
          const value = event.target.value;
          if (remaining.includes(value)) setSelected([...selected, value]);
        }}
      >
        <option disabled value="">
          {!remaining.length
            ? "All allergens selected"
            : selected.length
              ? "Add another allergen"
              : "Select an allergen"}
        </option>
        {remaining.map((value) => (
          <option key={value} value={value}>
            {label(value)}
          </option>
        ))}
      </select>
      <div className="allergen-tags" aria-live="polite">
        {selected.map((value) => (
          <React.Fragment key={value}>
            <input type="hidden" name="allergens" value={value} />
            <button
              type="button"
              aria-label={"Remove " + label(value)}
              onClick={() =>
                setSelected(selected.filter((item) => item !== value))
              }
            >
              {label(value)}
              <X size={15} aria-hidden="true" />
            </button>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function Hours({ place }) {
  const [start, end] = place.open_hours.split("-");
  return (
    <small className="hours">
      <b className={place.is_open ? "open" : "closed"}>
        {place.is_open ? "Open" : "Closed"}
      </b>{" "}
      {start} &ndash; {end} IST {end < start ? "(next day)" : ""}
    </small>
  );
}
function RestaurantCard({ place, open }) {
  const times = place.dishes.map((d) => d.eta_minutes);
  const min = Math.min(...times);
  const max = Math.max(...times);
  return (
    <div className="menu-group restaurant-card">
      <div className="row">
        <Store size={22} />
        <span className="grow" />
        <b aria-label={"Rating " + place.rating}>★ {place.rating}</b>
      </div>
      <h3>{place.name}</h3>
      <Hours place={place} />
      <small>
        {place.cuisine} &middot; {place.dishes.length}{" "}
        {place.dishes.length === 1 ? "dish" : "dishes"}
      </small>
      {place.is_open && (
        <div className="row">
          <Clock3 size={16} /> {min}
          {max !== min && "\u2013" + max} min delivery
        </div>
      )}
      <button className="browse-menu" onClick={open}>
        View menu <ArrowUpRight />
      </button>
    </div>
  );
}

function Menu({ directory, profile, cart, edit, busy, close, openProfile }) {
  const [restaurants, setRestaurants] = useState(null);
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [restaurant, setRestaurant] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    const refresh = () =>
      api("restaurants?include_closed=true")
        .then((data) => {
          if (active) {
            setRestaurants(data.restaurants);
            setFailed(false);
          }
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [attempt]);
  const [selected, selectPlace] = useState("");
  const listing = directory && !selected;
  const [dishQuery, setDishQuery] = useState("");
  const [diet, setDiet] = useState("All");
  const term = (selected ? dishQuery : query).trim().toLowerCase();
  const places = (restaurants || []).filter(
    (r) => !cuisine || r.cuisine === cuisine,
  );
  const matches = places
    .filter((r) =>
      selected ? r.id === selected : !restaurant || r.id === restaurant,
    )
    .map((r) => ({
      ...r,
      dishes: r.dishes.filter(
        (d) =>
          (diet === "All" ||
            (diet === "Jain" && d.veg_type === "veg" && d.jain_friendly) ||
            (diet === "Veg only" && d.veg_type === "veg") ||
            (diet === "Non-veg only" && d.veg_type === "nonveg")) &&
          (selected || restaurant
            ? d.name
            : [r.name, r.cuisine, d.name].join(" ")
          )
            .toLowerCase()
            .includes(term),
      ),
    }))
    .filter((r) => r.dishes.length);
  const cuisines = [
    ...new Set((restaurants || []).map((r) => r.cuisine)),
  ].sort();
  function reset() {
    setQuery("");
    setDishQuery("");
    setDiet("All");
    setRestaurant("");
    setCuisine("");
  }
  return (
    <div className="menu-view">
      <div className="row">
        <h2>{listing ? "Restaurants" : "Menu"}</h2>
        <span className="grow" />
        <button onClick={selected ? () => selectPlace("") : close}>
          <ArrowLeft />
          {selected ? "Restaurants" : "Back to chat"}
        </button>
      </div>
      <button className="menu-profile" onClick={openProfile}>
        <SlidersHorizontal />
        {profile.city} · {diets[profile.diet]}
        {profile.allergens.length
          ? " · Excluding " + profile.allergens.join(", ").replaceAll("_", " ")
          : ""}
      </button>
      <div className="diet-switch" role="group" aria-label="Filter dishes">
        {["All", "Veg only", "Jain", "Non-veg only"].map((x) => (
          <button key={x} aria-pressed={x === diet} onClick={() => setDiet(x)}>
            {x}
          </button>
        ))}
      </div>
      {selected && (
        <input
          type="search"
          className="dish-search"
          aria-label="Search dishes in this restaurant"
          placeholder={
            "Search dishes at " +
            restaurants?.find((r) => r.id === selected)?.name
          }
          value={dishQuery}
          onChange={(e) => setDishQuery(e.target.value)}
        />
      )}
      {!selected && (
        <div
          className={
            listing ? "menu-controls restaurant-controls" : "menu-controls"
          }
        >
          <label>
            <Search size={18} />
            <input
              type="search"
              aria-label={listing ? "Search restaurants" : "Search menu"}
              placeholder={
                listing
                  ? "Restaurant, cuisine or dish"
                  : "Search dishes or restaurants"
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Cuisine"
            value={cuisine}
            onChange={(e) => {
              setCuisine(e.target.value);
              setRestaurant("");
            }}
          >
            <option value="">All cuisines</option>
            {cuisines.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {!listing && (
            <select
              aria-label="Restaurant"
              value={restaurant}
              onChange={(e) => {
                setRestaurant(e.target.value);
                setQuery("");
              }}
            >
              <option value="">All restaurants</option>
              {places.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {failed ? (
        <div className="row">
          Couldn’t load the menu.
          <button onClick={() => retry(attempt + 1)}>Try again</button>
        </div>
      ) : !restaurants ? (
        <p>Loading menu…</p>
      ) : (
        <>
          <div className="menu-count row" aria-live="polite">
            {matches.reduce((n, r) => n + r.dishes.length, 0)} dishes ·{" "}
            {matches.length}{" "}
            {matches.length === 1 ? "restaurant" : "restaurants"}
            <span className="grow" />
            {((selected ? dishQuery : query || restaurant || cuisine) ||
              diet !== "All") && <button onClick={reset}>Clear filters</button>}
          </div>
          <div
            className={listing ? "menu-results place-grid" : "menu-results"}
            key={[selected, term, restaurant, cuisine].join(":")}
          >
            {!matches.length && (
              <p>No matches. Try another search or check your preferences.</p>
            )}
            {matches.map((r) =>
              listing ? (
                <RestaurantCard
                  key={r.id}
                  place={r}
                  open={() => {
                    setDishQuery("");
                    selectPlace(r.id);
                  }}
                />
              ) : (
                <div className="menu-group" key={r.id}>
                  <div className="row">
                    <h3>{r.name}</h3>
                    <span className="grow" />
                    <b>★ {r.rating}</b>
                  </div>
                  <small>{r.cuisine}</small>
                  <Hours place={r} />
                  {r.dishes.map((d) => {
                    const qty =
                      cart.items.find((i) => i.id === d.id)?.quantity || 0;
                    return (
                      <div className="dish-row" key={d.id}>
                        <div>
                          <b>{d.name}</b>
                          <small>
                            ₹{d.price} · {d.eta_minutes} min · ★ {d.rating}
                          </small>
                          <small>
                            {d.jain_friendly && d.veg_type === "veg"
                              ? "Jain-friendly"
                              : { veg: "Veg", egg: "Egg", nonveg: "Non-veg" }[
                                  d.veg_type
                                ]}{" "}
                            · Spice {d.spice_level}/5
                          </small>
                          <small>
                            Allergens ·{" "}
                            {d.allergens.join(", ").replaceAll("_", " ") ||
                              "None listed"}
                          </small>
                        </div>
                        <div className="dish-actions">
                          {qty > 0 && (
                            <>
                              <button
                                disabled={busy}
                                aria-label={"Decrease " + d.name}
                                onClick={() => edit(d, qty - 1)}
                              >
                                <Minus />
                              </button>
                              {qty}
                            </>
                          )}
                          <button
                            disabled={busy || !r.is_open || qty >= 99}
                            aria-label={"Add " + d.name}
                            onClick={() => edit(d, qty + 1)}
                          >
                            {!qty && (r.is_open ? "Add" : "Closed")}
                            <Plus />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
export default function App() {
  const [menu, setMenu] = useState(false);
  const [p, P] = useState(initial),
    [opts, O] = useState({ cities: [], allergens: [] }),
    [cart, C] = useState({ items: [], total: 0 }),
    [msgs, M] = useState(() => {
      try {
        const cached = JSON.parse(sessionStorage.twiggyChat || "null");
        return cached?.session === sessionStorage.twiggy && cached?.messages
          ? cached.messages
          : [];
      } catch {
        return [];
      }
    }),
    [input, I] = useState(""),
    [busy, B] = useState(false),
    [modal, D] = useState(""),
    [err, E] = useState(""),
    [voice, V] = useState(false),
    [orders, H] = useState([]),
    [order, A] = useState(null),
    [ready, R] = useState(false);
  useEffect(() => {
    if (!ready || busy) return;
    if (!msgs.length) sessionStorage.removeItem("twiggyChat");
    else
      sessionStorage.twiggyChat = JSON.stringify({
        session: sessionStorage.twiggy,
        messages: msgs.slice(-40),
      });
  }, [msgs, busy, ready]);
  const readReplies = useRef(false);
  const [mic, setMic] = useState("off");
  const recognition = useRef(null);
  const abortMic = useCallback(() => {
    const current = recognition.current;
    recognition.current = null;
    if (current) current.abort();
    setMic("off");
  }, []);
  useEffect(() => {
    if (modal || menu || busy) abortMic();
  }, [modal, menu, busy, abortMic]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) abortMic();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      const current = recognition.current;
      recognition.current = null;
      current?.abort();
    };
  }, [abortMic]);
  const end = useRef(),
    field = useRef();
  const load = useCallback(async () => {
    const profile = await api("profile");
    P(profile);
    C(await api("cart"));
    const history = await api("orders");
    H(history);
    A(history[0] || null);
    R(true);
  }, []);
  const guest = useCallback(async () => {
    M([]);
    sessionStorage.twiggy = (await api("guest", initial)).token;
    await load();
  }, [load]);
  useEffect(() => {
    api("options")
      .then(O)
      .catch((e) => E(e.message));
    (sessionStorage.twiggy ? load().catch(guest) : guest()).catch((e) =>
      E(e.message),
    );
  }, [guest, load]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs, order]);
  useEffect(() => {
    if (!ready || busy) return;
    const id = setInterval(() => {
      if (!document.hidden)
        api("cart")
          .then(C)
          .catch(() => {});
    }, 5000);
    return () => clearInterval(id);
  }, [ready, busy]);
  const oid = order?.order_id;
  useEffect(() => {
    if (!oid) return;
    const ctrl = new AbortController();
    lines(
      "events/" + oid,
      null,
      (l) => {
        const status = l.slice(6);
        A((o) => ({ ...o, status }));
        H((h) => h.map((o) => (o.order_id === oid ? { ...o, status } : o)));
      },
      ctrl.signal,
    ).catch(() => {
      if (!ctrl.signal.aborted)
        E("Live updates paused. Open Orders to check the latest status.");
    });
    return () => ctrl.abort();
  }, [oid]);
  async function cancelOrder(id) {
    const path = "orders/" + id;
    try {
      E("");
      const current = await api(path);
      const rate = current.refund_percent;
      if (current.status === "CANCELLED" || rate == null)
        throw Error("This order can no longer be cancelled.");
      const amount = "INR " + (current.refund_paise / 100).toFixed(2);
      const warning =
        rate === 0
          ? "Preparation has started. You will receive no refund."
          : rate === 70
            ? "The restaurant has accepted your order. You will receive only a 70% refund (" +
              amount +
              ")."
            : "You will receive a full refund (" + amount + ").";
      if (!window.confirm(warning + "\n\nCancel this order?"))
        return "Cancellation declined.";
      const result = await api(path + "/cancel", {
        confirmed_refund_percent: rate,
      });
      A((old) => (old?.order_id === id ? result : old));
      H((old) => old.map((o) => (o.order_id === id ? result : o)));
      return "Order cancelled. Refund: " + amount + ".";
    } catch (e) {
      E(e.message);
      return e.message;
    }
  }
  async function send(text, displayText) {
    if (busy || !ready || !text.trim()) return;
    if (
      (!p.email || p.needs_contact) &&
      /^(yes|haan|han|हाँ|checkout|preview|preview order)[.! ]*$/i.test(
        text.trim(),
      )
    ) {
      E("");
      D(p.email ? "profile" : "login");
      return;
    }
    setMenu(false);
    I("");
    B(true);
    E("");
    D("");
    let cancelId;
    let m = { text: displayText || text, reply: "", tools: [] };
    M((a) => [...a, m]);
    try {
      await lines("chat", { text, receipt: msgs.at(-1)?.receipt }, (line) => {
        const v = JSON.parse(line);
        if (v.tool) m.tools = [...m.tools, v];
        if (v.restaurants) m.places = v.restaurants;
        if (v.lines)
          m.lines = v.lines.map(({ id, name, quantity }) => ({
            id,
            name,
            quantity,
          }));
        if (v.delta) m.reply += v.delta;
        if (v.kind) {
          m.kind = v.kind;
          m.receipt = v.receipt;
        }
        if (v.cancel_request) cancelId = v.cancel_request;
        if (v.order) {
          A(v.order);
          H((a) => [
            v.order,
            ...a.filter((o) => o.order_id !== v.order.order_id),
          ]);
        }
        M((a) => [...a.slice(0, -1), { ...m }]);
      });
      if (cancelId) {
        m.reply = await cancelOrder(cancelId);
        M((a) => [...a.slice(0, -1), { ...m }]);
      }
      if (readReplies.current) speak(m.reply);
    } catch {
      m.reply =
        "I lost the connection. Please check your cart and recent orders before retrying.";
      m.kind = "error";
      M((a) => [...a.slice(0, -1), { ...m }]);
    } finally {
      try {
        C(await api("cart"));
      } catch (e) {
        E(e.message);
      }
      B(false);
      field.current?.focus();
    }
  }
  function listen() {
    const current = recognition.current;
    if (current) {
      if (mic === "starting") return abortMic();
      if (mic === "on") {
        setMic("stopping");
        try {
          current.stop();
        } catch {
          abortMic();
        }
      }
      return;
    }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech)
      return E("Voice input needs a browser with speech recognition.");
    E("");
    stopSpeech();
    const draft = input.trim();
    try {
      const r = new Speech();
      recognition.current = r;
      setMic("starting");
      r.lang = "en-IN";
      r.interimResults = true;
      const active = () => recognition.current === r;
      const finish = () => {
        if (active()) {
          recognition.current = null;
          setMic("off");
        }
      };
      r.onstart = r.onaudiostart = () => {
        if (active()) setMic("on");
      };
      r.onaudioend = () => {
        if (active()) setMic("finishing");
      };
      r.onresult = (e) => {
        if (!active()) return;
        const words = Array.from(e.results, (result) => result[0].transcript)
          .join(" ")
          .trim();
        I([draft, words].filter(Boolean).join(" "));
      };
      r.onerror = (e) => {
        if (!active()) return;
        finish();
        if (e.error !== "aborted")
          E(
            e.error === "not-allowed"
              ? "Allow microphone access in your browser to use voice input."
              : "I couldn’t hear you. Please try again or type your message.",
          );
      };
      r.onend = finish;
      r.start();
    } catch {
      recognition.current = null;
      setMic("off");
      E("Couldn’t start the microphone. Check your browser permissions.");
    }
  }
  const audio = useRef(null);
  const playback = useRef(null);
  const [speaking, setSpeaking] = useState(false);
  const stopSpeech = useCallback(() => {
    const previous = playback.current;
    playback.current = null;
    previous?.abort();
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);
  useEffect(
    () => () => {
      stopSpeech();
      audio.current?.close();
    },
    [stopSpeech],
  );
  async function speak(text) {
    stopSpeech();
    const job = new AbortController();
    playback.current = job;
    const active = () => playback.current === job;
    const finish = () => {
      if (active()) {
        playback.current = null;
        setSpeaking(false);
      }
    };
    const failed = () => {
      if (!active()) return;
      finish();
      readReplies.current = false;
      V(false);
      E(
        "Audio couldn’t start. Check that the tab is unmuted and try Read aloud again.",
      );
    };
    const words = text.slice(0, 1200);
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) {
      try {
        // Resume on the user's tap before waiting for any network work.
        const ctx = (audio.current ||= new Audio());
        if (ctx.state !== "running") await ctx.resume();
        if (!active()) return;
        const response = await request(
          "speech",
          { text: words },
          "POST",
          job.signal,
        );
        if (!response.ok) throw new Error();
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        if (!active()) return;
        if (!buffer.length || ctx.state !== "running") throw new Error();
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.onended = () => {
          source.disconnect();
          finish();
        };
        job.signal.addEventListener("abort", () => source.stop(), {
          once: true,
        });
        source.start();
        setSpeaking(true);
        return;
      } catch {
        if (!active()) return;
      }
    }
    try {
      const synth = window.speechSynthesis;
      if (!synth || !window.SpeechSynthesisUtterance) return failed();
      const line = new window.SpeechSynthesisUtterance(words);
      line.lang = "en-IN";
      const voices = synth.getVoices?.() || [];
      const local =
        voices.find((v) => v.localService && v.lang === "en-IN") ||
        voices.find((v) => v.localService && v.lang.startsWith("en"));
      if (local) {
        line.voice = local;
        line.lang = local.lang;
      }
      const timeout = setTimeout(() => {
        if (active()) {
          failed();
          synth.cancel();
        }
      }, 5000);
      job.signal.addEventListener("abort", () => clearTimeout(timeout), {
        once: true,
      });
      line.onstart = () => {
        clearTimeout(timeout);
        if (active()) setSpeaking(true);
      };
      line.onend = () => {
        clearTimeout(timeout);
        finish();
      };
      line.onerror = () => {
        clearTimeout(timeout);
        failed();
      };
      if (synth.paused) synth.resume();
      synth.speak(line);
    } catch {
      failed();
    }
  }
  function toggleVoice() {
    E("");
    readReplies.current = !readReplies.current;
    V(readReplies.current);
    if (!readReplies.current) {
      stopSpeech();
      return;
    }
    abortMic();
    speak(
      msgs.at(-1)?.reply || "Read aloud is on. I’ll read my replies to you.",
    );
  }
  async function edit(i, n) {
    if (busy) return;
    B(true);
    E("");
    try {
      C(await api("cart", { dish_id: i.id, quantity: n, mode: "set" }));
      M((a) => a.map((m) => ({ ...m, kind: "", receipt: null })));
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.target),
      data = Object.fromEntries(f);
    let notice = "";
    try {
      if (modal === "profile") {
        const address = (prefix = "") =>
          Object.fromEntries(
            ["building", "floor", "street", "area", "city"].map((key) => [
              key,
              f.get(prefix + key).trim(),
            ]),
          );
        await api(
          "profile",
          {
            phone: data.phone,
            diet: data.diet,
            budget: data.budget,
            primary_address: address(),
            secondary_address: f.has("secondary_city")
              ? address("secondary_")
              : null,
            active_address: data.active_address,
            allergens: f.getAll("allergens"),
          },
          "PUT",
        );
      } else {
        const auth = await api(
          modal,
          modal === "signup" ? { ...data, profile: p } : data,
        );
        sessionStorage.twiggy = auth.token;
        notice = auth.notice || "";
        setMenu(false);
      }
      await load();
      if (modal === "profile")
        M((a) => a.map((m) => ({ ...m, kind: "", receipt: null })));
      else M([]);
      D("");
      E(notice);
    } catch (e) {
      E(e.message);
    }
  }
  const count = cart.items.reduce((a, i) => a + i.quantity, 0);
  const settings = (
    <button className="pref" onClick={() => D("profile")}>
      <SlidersHorizontal size={15} />
      {diets[p.diet]} · ₹{p.budget}
      {p.allergens.length ? " · " + p.allergens.length + " exclusions" : ""}
    </button>
  );
  return (
    <>
      <header>
        <strong>
          <Sparkles fill="currentColor" />
          twiggy
        </strong>
        <button className="city" onClick={() => D("profile")}>
          <MapPin size={18} />
          {p.city}
          <ChevronDown size={15} />
        </button>
        <span className="grow" />
        <button
          className="menu-toggle"
          aria-pressed={menu === true}
          disabled={!ready || busy}
          onClick={() => setMenu(menu !== true)}
        >
          <BookOpen />
          Menu
        </button>
        <button
          className="menu-toggle restaurant-toggle"
          aria-pressed={menu === "restaurants"}
          disabled={!ready || busy}
          onClick={() =>
            setMenu(menu === "restaurants" ? false : "restaurants")
          }
        >
          <Store /> Restaurants
        </button>
        <button
          title="New chat"
          disabled={busy}
          onClick={async () => {
            try {
              abortMic();
              stopSpeech();
              await api("chat/reset", {});
              setMenu(false);
              M([]);
              E("");
            } catch {
              E("Please try starting a new chat again.");
            }
          }}
        >
          <MessageCirclePlus /> <span>New chat</span>
        </button>
        <button
          title="Orders"
          onClick={async () => {
            if (!p.email) {
              E("");
              D("login");
              return;
            }
            H(await api("orders"));
            D("orders");
          }}
        >
          <History />
          <span>Orders</span>
        </button>
        <button
          className="account"
          onClick={() => D(p.email ? "profile" : "login")}
        >
          <UserRound size={18} />
          <span>{p.email ? p.email.split("@")[0] : "Log in"}</span>
        </button>
        <button className="mobile" onClick={() => D("cart")}>
          <ShoppingBag />
          Cart{count > 0 && <span className="cart-badge">{count}</span>}
        </button>
      </header>
      <main>
        <section>
          {menu ? (
            <>
              <Menu
                directory={menu === "restaurants"}
                key={JSON.stringify([menu, p.city, p.diet, p.allergens])}
                profile={p}
                cart={cart}
                edit={edit}
                busy={busy}
                close={() => setMenu(false)}
                openProfile={() => D("profile")}
              />
              {!modal && err && <p role="alert">{err}</p>}
            </>
          ) : (
            <>
              <div className="scroll">
                {!msgs.length ? (
                  <div className="welcome">
                    <Genie />
                    <h1>
                      Hey, I’m <em>Genie!</em>
                    </h1>
                    <p>What are you craving today?</p>
                    <div className="ideas">
                      {prompts.map(([Icon, title, subtitle, text], n) => (
                        <button
                          disabled={busy || !ready}
                          key={title}
                          onClick={() => send(text)}
                        >
                          <i className={"tone" + n}>
                            <Icon size={21} />
                          </i>
                          <div>
                            {title}
                            <small>{subtitle}</small>
                          </div>
                          <ArrowUpRight size={16} />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  msgs.map((m, n) => (
                    <article key={n}>
                      <div className="bubble">{m.text}</div>
                      <b>
                        <Sparkles size={17} /> Genie
                      </b>
                      {!!m.tools.length && (
                        <details>
                          <summary>
                            <Terminal size={14} /> {m.tools.length}{" "}
                            {m.tools.length === 1 ? "tool call" : "tool calls"}
                          </summary>
                          {m.tools.map((v, k) => (
                            <div key={k}>
                              <b>{v.tool}</b>{" "}
                              {Object.entries(v.args)
                                .filter(([, x]) => x != null && String(x))
                                .map(([a, x]) => a + " = " + x)
                                .join(" · ")}
                            </div>
                          ))}
                        </details>
                      )}
                      {n === msgs.length - 1 && m.kind === "contact" && (
                        <button
                          className="primary"
                          onClick={() => D("profile")}
                        >
                          Complete profile
                        </button>
                      )}
                      <div className="reply">
                        {m.reply
                          ? m.reply.split("\n").map((line, index) => (
                              <div
                                key={index}
                                className={
                                  /^(Restaurant|Price|Quantity):/.test(line)
                                    ? "chat-detail"
                                    : ""
                                }
                              >
                                {line}
                              </div>
                            ))
                          : "Checking..."}
                      </div>
                      {n === msgs.length - 1 &&
                        m.kind === "restaurant" &&
                        m.places?.map((place) => (
                          <button
                            className="browse-menu"
                            key={place.id}
                            disabled={busy || !place.open}
                            onClick={() =>
                              send("checkout " + place.id, place.name)
                            }
                          >
                            {place.name}
                            {place.open ? "" : " (closed)"}
                          </button>
                        ))}
                      {n === msgs.length - 1 &&
                        [
                          "contact",
                          "fulfillment",
                          "preview",
                          "restaurant",
                          "second",
                          "login",
                        ].includes(m.kind) &&
                        m.lines?.map((item) => (
                          <div className="row chat-qty" key={item.id}>
                            <span className="grow">{item.name}</span>
                            {[-1, 1].map((step) => (
                              <button
                                key={step}
                                disabled={
                                  busy ||
                                  item.quantity + step < 1 ||
                                  item.quantity + step > 99
                                }
                                aria-label={
                                  (step < 0 ? "Decrease " : "Increase ") +
                                  item.name
                                }
                                onClick={() =>
                                  send(
                                    "quantity " +
                                      item.id +
                                      " " +
                                      (item.quantity + step),
                                    item.name +
                                      " \u00d7 " +
                                      (item.quantity + step),
                                  )
                                }
                              >
                                {step < 0 ? <Minus /> : <Plus />}
                              </button>
                            ))}
                          </div>
                        ))}
                      {n === msgs.length - 1 &&
                        p.email &&
                        m.kind === "fulfillment" && (
                          <label className="fulfillment">
                            Order type
                            <select
                              aria-label="Order type"
                              defaultValue=""
                              disabled={busy}
                              onChange={(e) => send(e.target.value)}
                            >
                              <option value="" disabled>
                                Choose an order type
                              </option>
                              <option value="Dine in">Dine in</option>
                              <option value="Takeaway">Takeaway</option>
                              <option value="Delivery">Delivered</option>
                            </select>
                          </label>
                        )}
                      {n === msgs.length - 1 &&
                        !p.email &&
                        ["login", "preview", "second"].includes(m.kind) && (
                          <button
                            className="primary"
                            disabled={busy}
                            onClick={() => {
                              E("");
                              D("login");
                            }}
                          >
                            Log in to order
                          </button>
                        )}
                      {n === msgs.length - 1 &&
                        p.email &&
                        ["preview", "second"].includes(m.kind) && (
                          <div className="row">
                            <button
                              className="primary"
                              disabled={busy}
                              onClick={() => send("yes")}
                            >
                              <Check /> Yes, confirm
                            </button>
                            <button onClick={() => send("no")}>
                              No thanks
                            </button>
                          </div>
                        )}
                    </article>
                  ))
                )}
                {order && (
                  <div className="status">
                    <Clock3 size={16} /> Latest order ·{" "}
                    {(order.fulfillment || "delivery").replaceAll("_", " ")} · ₹
                    {order.total} · {order.status.replaceAll("_", " ")}
                  </div>
                )}
                <div ref={end} />
              </div>
              <footer>
                {!modal && err && <p role="alert">{err}</p>}
                <div className="row">
                  {settings}
                  <span className="grow" />
                  <button
                    className="read-replies"
                    title="Read Genie’s replies aloud"
                    aria-pressed={voice}
                    onClick={toggleVoice}
                  >
                    {voice ? <Volume2 /> : <VolumeX />}{" "}
                    {speaking
                      ? "Speaking…"
                      : voice
                        ? "Read aloud on"
                        : "Read aloud"}
                  </button>
                </div>
                <form
                  className="composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (mic === "off") send(input);
                  }}
                >
                  <input
                    ref={field}
                    value={input}
                    onChange={(e) => I(e.target.value)}
                    readOnly={mic !== "off"}
                    placeholder={
                      mic === "on"
                        ? "Listening…"
                        : "Ask Genie for a dish, cuisine or budget…"
                    }
                    aria-label="Message Genie"
                  />
                  <button
                    type="button"
                    className="mic-toggle"
                    disabled={busy || mic === "stopping" || mic === "finishing"}
                    aria-pressed={mic === "on" || mic === "stopping"}
                    title={
                      mic === "starting"
                        ? "Cancel microphone request"
                        : mic === "on"
                          ? "Stop listening"
                          : "Start voice input"
                    }
                    onClick={listen}
                  >
                    {mic === "on" || mic === "stopping" ? <Mic /> : <MicOff />}
                    <span aria-live="polite">
                      {
                        {
                          off: "Mic off",
                          starting: "Starting…",
                          on: "Mic on",
                          stopping: "Stopping…",
                          finishing: "Mic off",
                        }[mic]
                      }
                    </span>
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !ready || mic !== "off"}
                    title="Send"
                  >
                    <ArrowUp size={23} />
                  </button>
                </form>
                <small>
                  <ShieldCheck size={14} /> You confirm before every order
                </small>
              </footer>
            </>
          )}
        </section>
        <aside className={modal === "cart" ? "shown" : ""}>
          <div className="row">
            <ShoppingBag size={22} />
            <h2>Your cart</h2>
            <label>{count}</label>
            <span className="grow" />
            <button className="mobile" onClick={() => D("")}>
              <X />
            </button>
          </div>
          {!count ? (
            <div className="empty">
              <Bag />
              <h3>Your cart is empty</h3>
              <p>
                {menu
                  ? "Add a dish from the menu."
                  : "Ask Genie or browse the menu."}
              </p>
              {!menu && (
                <button
                  className="browse-menu"
                  disabled={busy || !ready}
                  onClick={() => {
                    D("");
                    setMenu(true);
                  }}
                >
                  <BookOpen />
                  Browse menu
                </button>
              )}
            </div>
          ) : (
            <div className="items">
              {cart.items.map((i) => (
                <div className="item" key={i.id}>
                  <b>{i.name}</b>
                  <small>
                    {i.restaurant}
                    {!i.is_open && " (closed)"} · Spice {i.spice_level}/5
                  </small>
                  <small>
                    Allergens · {i.allergens.join(", ") || "None listed"}
                  </small>
                  <div className="row">
                    <button
                      disabled={busy}
                      onClick={() => edit(i, i.quantity - 1)}
                    >
                      <Minus />
                    </button>
                    {i.quantity}
                    <button
                      disabled={busy || !i.is_open}
                      onClick={() => edit(i, i.quantity + 1)}
                    >
                      <Plus />
                    </button>
                    <span className="grow" />₹{i.price * i.quantity}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="total">
            <button className="cart-address" onClick={() => D("profile")}>
              <MapPin size={16} />
              {p.active_address === "secondary"
                ? "Secondary"
                : "Primary"} · {p.city}
              <ChevronDown size={14} />
            </button>
            {new Set(cart.items.map((i) => i.restaurant_id)).size > 1 && (
              <small>Each restaurant requires a separate order.</small>
            )}
            <div className="row">
              Subtotal
              <span className="grow" />₹{cart.total}
            </div>
            <small>
              {count ? cart.eta_minutes + " min · " : ""}Budget ₹{p.budget}
            </small>
            <button
              className="primary"
              disabled={!count || busy}
              onClick={() => send("preview")}
            >
              {!p.email
                ? "Log in to order"
                : p.needs_contact
                  ? "Complete profile to order"
                  : "Review order"}{" "}
              <ArrowUpRight />
            </button>
          </div>
        </aside>
      </main>
      {modal && modal !== "cart" && (
        <div className="shade">
          <div className="dialog">
            <div className="row">
              <h2>
                {
                  {
                    login: "Log in",
                    signup: "Create account",
                    profile: "Delivery & preferences",
                    orders: "Your orders",
                  }[modal]
                }
              </h2>
              <span className="grow" />
              <button
                onClick={() => {
                  E("");
                  D("");
                }}
              >
                <X />
              </button>
            </div>
            {modal === "orders" ? (
              orders.length ? (
                orders.map((o) => (
                  <div className="item" key={o.order_id}>
                    {o.items.map((i) => i.quantity + " × " + i.name).join(", ")}
                    <small>
                      ₹{o.total} · {o.fulfillment.replaceAll("_", " ")} ·{" "}
                      {o.status}
                    </small>
                    <small>{o.address}</small>
                    {o.status === "CANCELLED" && o.refund_paise != null && (
                      <small>
                        Refund: INR {(o.refund_paise / 100).toFixed(2)} (
                        {o.refund_percent}%)
                      </small>
                    )}
                    {["PLACED", "ACCEPTED", "PREPARING"].includes(o.status) && (
                      <button onClick={() => cancelOrder(o.order_id)}>
                        Cancel order
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <p>No orders yet.</p>
              )
            ) : (
              <form key={modal} onSubmit={save}>
                {modal === "profile" ? (
                  <>
                    <label>
                      Phone number (required to order)
                      <input
                        type="tel"
                        autoComplete="tel"
                        name="phone"
                        defaultValue={p.phone || ""}
                        maxLength="24"
                        placeholder="+91 98765 43210"
                      />
                    </label>
                    <small>
                      All orders require a phone number, building number,
                      street, area and city for the selected address. Floor is
                      optional.
                    </small>
                    <Addresses profile={p} cities={opts.cities} />
                    <label>
                      Diet
                      <select name="diet" defaultValue={p.diet}>
                        {Object.entries(diets).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Budget (₹)
                      <input
                        type="number"
                        min="1"
                        required
                        name="budget"
                        defaultValue={p.budget}
                      />
                    </label>
                    <AllergenPicker
                      options={opts.allergens}
                      initialValues={p.allergens}
                    />
                    <small>
                      Changing city, diet or allergens clears your cart.
                    </small>
                  </>
                ) : (
                  <>
                    <input
                      required
                      name="email"
                      type="email"
                      placeholder="Email"
                    />
                    <input
                      required
                      type="password"
                      name="password"
                      minLength="8"
                      maxLength="128"
                      autoComplete={
                        modal === "signup" ? "new-password" : "current-password"
                      }
                      aria-label="Password"
                      pattern={
                        modal === "signup"
                          ? String.raw`(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[\p{P}\p{S}]).{8,128}`
                          : undefined
                      }
                      aria-describedby={
                        modal === "signup" ? "password-help" : undefined
                      }
                      placeholder="Password"
                    />
                    {modal === "signup" && (
                      <small id="password-help">
                        Use 8–128 characters with at least one uppercase letter,
                        one lowercase letter, a number and a special character
                        (like ! or @).
                      </small>
                    )}
                  </>
                )}
                {modal === "login" && count > 0 && (
                  <small>
                    Log in to review your cart. You’ll confirm before the order
                    is placed.
                  </small>
                )}
                <button className="primary">
                  {
                    {
                      login: "Log in",
                      profile: "Save preferences",
                      signup: "Sign up",
                    }[modal]
                  }
                </button>
              </form>
            )}
            {err && <p role="alert">{err}</p>}
            {["signup", "login"].includes(modal) && (
              <button
                onClick={() => {
                  E("");
                  D(modal === "login" ? "signup" : "login");
                }}
              >
                {modal === "login" ? "Create an account" : "Back to login"}
              </button>
            )}
            {modal === "profile" && p.email && (
              <button
                onClick={async () => {
                  stopSpeech();
                  readReplies.current = false;
                  V(false);
                  await api("logout", {});
                  await guest();
                  M([]);
                  D("");
                }}
              >
                Log out
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
