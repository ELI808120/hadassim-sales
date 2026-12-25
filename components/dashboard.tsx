"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { NEIGHBORHOODS } from "@/lib/neighborhoods";
import PhoneHelp, { PHONE_NUMBER } from "@/components/phone-help";

type Agent = { id: number; name: string; allocated: number; taken: number; paid: number; note: string };
type Order = {
  id: number;
  name: string;
  phone: string;
  neighborhood: string;
  quantity: number;
  source: string;
  taken: number;
  created_at: string;
};
type Delivery = { id: number; quantity: number; delivered_at: string; created_at: string };
type Data = {
  settings: { grower_total: number; price_per_unit: number; last_ivr_at: string | null };
  agents: Agent[];
  orders: Order[];
  deliveries: Delivery[];
};

type Tab = "summary" | "agents" | "sales";
type Filter = "all" | "ramot_alef" | "ramot_gimel" | "sanhedria";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "summary", label: "סיכום", icon: "▦" },
  { key: "agents", label: "סוכנים ומגדל", icon: "👥" },
  { key: "sales", label: "מכירה בשכונות", icon: "🛒" },
];

function fmtNum(n: number): string {
  return Math.round(n).toLocaleString("he-IL");
}
function money(n: number): string {
  return "₪" + Math.round(n).toLocaleString("he-IL");
}
function fmtDate(iso: string): string {
  if (!iso) return "";
  const d = iso.slice(0, 10).split("-");
  return d.length === 3 ? `${d[2]}/${d[1]}/${d[0]}` : iso;
}
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function Dashboard({ adminEmail }: { adminEmail: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<Tab>("summary");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);

  const [modal, setModal] = useState<
    | null
    | { kind: "delivery" }
    | { kind: "agent" }
    | { kind: "order"; neighborhood?: string }
    | { kind: "pickup"; agent: Agent }
    | { kind: "payment"; agent: Agent }
  >(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/data", { cache: "no-store" });
    if (!res.ok) {
      setError("אין הרשאה או שגיאה בטעינת הנתונים");
      return;
    }
    setError("");
    setData((await res.json()) as Data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const flash = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(""), 2600);
  };

  const api = async (url: string, method: string, body?: unknown): Promise<boolean> => {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { "content-type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      flash("שגיאה בשמירה");
      return false;
    }
    await load();
    return true;
  };

  if (error) return <div className="wrap"><div className="msg err">{error}</div></div>;
  if (!data) return <div className="wrap"><p className="muted">טוען…</p></div>;

  const price = data.settings.price_per_unit;
  const growerTotal = data.settings.grower_total;
  const sumAllocated = data.agents.reduce((a, x) => a + x.allocated, 0);
  const sumTaken = data.agents.reduce((a, x) => a + x.taken, 0);
  const sumDue = data.agents.reduce((a, x) => a + x.allocated * price, 0);
  const sumPaid = data.agents.reduce((a, x) => a + x.paid, 0);
  const ordersTotal = data.orders.reduce((a, x) => a + x.quantity, 0);
  const ordersTaken = data.orders.filter((o) => o.taken).reduce((a, x) => a + x.quantity, 0);
  const lastDelivery = data.deliveries[0]?.delivered_at ?? "";
  const ivrActive = !!data.settings.last_ivr_at;

  const openSales = (f: Filter) => {
    setFilter(f);
    setTab("sales");
  };

  const quickAction =
    tab === "agents" ? (
      <button className="btn small" onClick={() => setModal({ kind: "delivery" })}>
        + קליטה מהמגדל
      </button>
    ) : (
      <button className="btn small" onClick={() => setModal({ kind: "order" })}>
        + הזמנה חדשה
      </button>
    );

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <div className="brand">מכירת הדסים</div>
          <nav className="tabs">
            {TABS.map((t) => (
              <button
                key={t.key}
                className={"tab" + (tab === t.key ? " active" : "")}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="header-actions">
            {quickAction}
            <span className="hide-mobile">
              <UserButton />
            </span>
          </div>
        </div>
      </header>

      <div className="wrap">
        {msg && <div className="msg ok">{msg}</div>}

        {tab === "summary" && (
          <>
            <div className="kpis">
              <div className="kpi">
                <div className="k-label">סה״כ מהמגדל</div>
                <div className="k-value">{fmtNum(growerTotal)}</div>
                <div className="k-sub">נותרו במלאי לחלוקה: {fmtNum(Math.max(0, growerTotal - sumAllocated))}</div>
              </div>
              <div className="kpi">
                <div className="k-label">חלוקה לסוכנים</div>
                <div className="k-value">
                  {fmtNum(sumTaken)} <span style={{ fontSize: 14, fontWeight: 500, color: "var(--muted)" }}>/ {fmtNum(sumAllocated)}</span>
                </div>
                <div className="k-sub">סוכם מול נלקח בפועל</div>
                <div className="bar">
                  <span style={{ width: sumAllocated ? Math.min(100, (sumTaken / sumAllocated) * 100) + "%" : "0%" }} />
                </div>
              </div>
              <div className="kpi">
                <div className="k-label">מצב גבייה (סוכנים)</div>
                <div className="k-value">{money(sumPaid)}</div>
                <div className={"k-sub" + (sumDue - sumPaid > 0 ? " bad" : " ok")}>
                  יתרה לגבייה: {money(sumDue - sumPaid)}
                </div>
              </div>
              <div className="kpi">
                <div className="k-label">מכירה בשכונות</div>
                <div className="k-value">{fmtNum(ordersTotal)}</div>
                <div className="k-sub">{fmtNum(ordersTaken)} מתוך {fmtNum(ordersTotal)} נאספו</div>
                <div className="bar">
                  <span style={{ width: ordersTotal ? Math.min(100, (ordersTaken / ordersTotal) * 100) + "%" : "0%" }} />
                </div>
              </div>
            </div>

            <PhoneHelp compact />

            <div className="neigh-cards">
              {NEIGHBORHOODS.map((nb) => {
                const list = data.orders.filter((o) => o.neighborhood === nb.key);
                const total = list.reduce((a, x) => a + x.quantity, 0);
                const taken = list.filter((o) => o.taken).reduce((a, x) => a + x.quantity, 0);
                return (
                  <button className="neigh-card" key={nb.key} onClick={() => openSales(nb.key)}>
                    <div className="n-name">{nb.label}</div>
                    <div className="n-nums">
                      <span>
                        סה״כ <b>{fmtNum(total)}</b>
                      </span>
                      <span>
                        נאסף <b>{fmtNum(taken)}</b>
                      </span>
                    </div>
                    <div className="bar">
                      <span style={{ width: total ? Math.min(100, (taken / total) * 100) + "%" : "0%" }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {tab === "agents" && (
          <>
            <div className="card">
              <div className="card-head">
                <div>
                  <div className="muted">סך הכל הדסים שהגיעו מהמגדל</div>
                  <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                    {fmtNum(growerTotal)}
                  </div>
                </div>
                <div style={{ textAlign: "left" }}>
                  <div className="muted">משלוח אחרון: {lastDelivery ? fmtDate(lastDelivery) : "—"}</div>
                  <div className="muted" style={{ marginTop: 4 }}>
                    מחיר ליחידה:{" "}
                    <input
                      type="number"
                      className="num-input"
                      min={0}
                      defaultValue={price}
                      key={price}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0 && v !== price) {
                          void api("/api/admin/settings", "PUT", { price_per_unit: v }).then((ok) => ok && flash("המחיר נשמר"));
                        }
                      }}
                    />{" "}
                    ₪
                  </div>
                </div>
                <button className="btn ghost small" onClick={() => setModal({ kind: "delivery" })}>
                  + הוספת משלוח
                </button>
              </div>
              {data.deliveries.length > 0 && (
                <div className="muted">
                  משלוחים:{" "}
                  {data.deliveries.map((d) => (
                    <span key={d.id} className="badge-n" style={{ marginInlineEnd: 6 }}>
                      {fmtDate(d.delivered_at)} · {fmtNum(d.quantity)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-head">
                <h2>סוכנים</h2>
                <button className="btn ghost small" onClick={() => setModal({ kind: "agent" })}>
                  + הוספת סוכן
                </button>
              </div>

              {data.agents.length === 0 ? (
                <div className="empty">אין סוכנים עדיין</div>
              ) : (
                <div className="table-scroll">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>שם הסוכן</th>
                        <th className="num">סה״כ הוזמן</th>
                        <th className="num">נלקח בפועל</th>
                        <th className="num">נותר לקחת</th>
                        <th className="num">לתשלום</th>
                        <th className="num">שולם</th>
                        <th className="num">יתרה לתשלום</th>
                        <th>פעולות</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.agents.map((a) => {
                        const leftTake = a.allocated - a.taken;
                        const due = a.allocated * price;
                        const leftPay = due - a.paid;
                        return (
                          <tr key={a.id}>
                            <td style={{ fontWeight: 600 }}>{a.name}</td>
                            <td className="num">{fmtNum(a.allocated)}</td>
                            <td className="num">{fmtNum(a.taken)}</td>
                            <td className="num">
                              {leftTake > 0 ? (
                                <span className="pill warn">{fmtNum(leftTake)}</span>
                              ) : (
                                <span className="pill ok">0 ✓</span>
                              )}
                            </td>
                            <td className="num">{money(due)}</td>
                            <td className="num">{money(a.paid)}</td>
                            <td className="num">
                              {leftPay > 0 ? (
                                <span className="pill bad">{money(leftPay)}</span>
                              ) : (
                                <span className="pill ok">שולם ✓</span>
                              )}
                            </td>
                            <td>
                              <button className="btn ghost small" onClick={() => setModal({ kind: "pickup", agent: a })}>
                                עדכון איסוף
                              </button>{" "}
                              <button className="btn ghost small" onClick={() => setModal({ kind: "payment", agent: a })}>
                                עדכון תשלום
                              </button>{" "}
                              <button
                                className="btn danger small"
                                onClick={async () => {
                                  if (!confirm(`למחוק את ${a.name}?`)) return;
                                  if (await api(`/api/admin/agents/${a.id}`, "DELETE")) flash("הסוכן נמחק");
                                }}
                              >
                                מחק
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th>סה״כ</th>
                        <th className="num">{fmtNum(sumAllocated)}</th>
                        <th className="num">{fmtNum(sumTaken)}</th>
                        <th className="num">{fmtNum(sumAllocated - sumTaken)}</th>
                        <th className="num">{money(sumDue)}</th>
                        <th className="num">{money(sumPaid)}</th>
                        <th className="num">{money(sumDue - sumPaid)}</th>
                        <th></th>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {tab === "sales" && (
          <SalesTab
            orders={data.orders}
            filter={filter}
            setFilter={setFilter}
            query={query}
            setQuery={setQuery}
            onlyPending={onlyPending}
            setOnlyPending={setOnlyPending}
            ivrActive={ivrActive}
            onToggle={async (o) => {
              await api(`/api/admin/orders/${o.id}`, "PATCH", { taken: o.taken ? 0 : 1 });
            }}
            onDelete={async (o) => {
              if (!confirm(`למחוק את ההזמנה של ${o.name}?`)) return;
              if (await api(`/api/admin/orders/${o.id}`, "DELETE")) flash("ההזמנה נמחקה");
            }}
            onAdd={() => setModal({ kind: "order", neighborhood: filter !== "all" ? filter : undefined })}
          />
        )}
      </div>

      <nav className="bottom-nav">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
            <span className="ico">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      {modal?.kind === "delivery" && (
        <Modal title="קליטת משלוח מהמגדל" onClose={() => setModal(null)}>
          <DeliveryForm
            onSubmit={async (quantity, date) => {
              const ok = await api("/api/admin/deliveries", "POST", { quantity, delivered_at: date });
              if (ok) {
                setModal(null);
                flash("המשלוח נרשם");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "agent" && (
        <Modal title="הוספת סוכן" onClose={() => setModal(null)}>
          <AgentForm
            onSubmit={async (name, allocated) => {
              const ok = await api("/api/admin/agents", "POST", { name, allocated });
              if (ok) {
                setModal(null);
                flash("הסוכן נוסף");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "order" && (
        <Modal title="הזמנה חדשה" onClose={() => setModal(null)}>
          <OrderForm
            defaultNeighborhood={modal.neighborhood ?? "ramot_alef"}
            onSubmit={async (name, phone, neighborhood, quantity) => {
              const ok = await api("/api/admin/orders", "POST", { name, phone, neighborhood, quantity });
              if (ok) {
                setModal(null);
                flash("ההזמנה נוספה");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "pickup" && (
        <Modal title={`עדכון איסוף — ${modal.agent.name}`} onClose={() => setModal(null)}>
          <PickupForm
            agent={modal.agent}
            onSubmit={async (taken) => {
              const ok = await api(`/api/admin/agents/${modal.agent.id}`, "PATCH", { taken });
              if (ok) {
                setModal(null);
                flash("האיסוף עודכן");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "payment" && (
        <Modal title={`עדכון תשלום — ${modal.agent.name}`} onClose={() => setModal(null)}>
          <PaymentForm
            agent={modal.agent}
            onSubmit={async (add) => {
              const ok = await api(`/api/admin/agents/${modal.agent.id}`, "PATCH", { paid: modal.agent.paid + add });
              if (ok) {
                setModal(null);
                flash("התשלום עודכן");
              }
              return ok;
            }}
          />
        </Modal>
      )}
    </>
  );
}

/* ---------- Sales tab ---------- */

function SalesTab({
  orders,
  filter,
  setFilter,
  query,
  setQuery,
  onlyPending,
  setOnlyPending,
  ivrActive,
  onToggle,
  onDelete,
  onAdd,
}: {
  orders: Order[];
  filter: Filter;
  setFilter: (f: Filter) => void;
  query: string;
  setQuery: (q: string) => void;
  onlyPending: boolean;
  setOnlyPending: (v: boolean) => void;
  ivrActive: boolean;
  onToggle: (o: Order) => Promise<void>;
  onDelete: (o: Order) => Promise<void>;
  onAdd: () => void;
}) {
  const sourceLabel: Record<string, string> = { phone: "טלפון", web: "אתר", manual: "ידני" };

  const list = useMemo(() => {
    const q = query.trim();
    return orders.filter((o) => {
      if (filter !== "all" && o.neighborhood !== filter) return false;
      if (onlyPending && o.taken) return false;
      if (q && !o.name.includes(q) && !o.phone.includes(q)) return false;
      return true;
    });
  }, [orders, filter, query, onlyPending]);

  const totalQty = list.reduce((a, x) => a + x.quantity, 0);
  const pendingQty = list.filter((o) => !o.taken).reduce((a, x) => a + x.quantity, 0);
  const nbLabel = filter === "all" ? "כל השכונות" : NEIGHBORHOODS.find((n) => n.key === filter)?.label ?? "";

  return (
    <>
            <div className="card">
        <div className="controls" style={{ marginBottom: 0 }}>
          <div className="segmented">
            <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>
              הכל
            </button>
            {NEIGHBORHOODS.map((nb) => (
              <button
                key={nb.key}
                className={filter === nb.key ? "active" : ""}
                onClick={() => setFilter(nb.key)}
              >
                {nb.label}
              </button>
            ))}
          </div>
          <input
            className="search"
            type="search"
            placeholder="חפש לפי שם או טלפון..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            className={"toggle-btn" + (onlyPending ? " on" : "")}
            onClick={() => setOnlyPending(!onlyPending)}
          >
            {onlyPending ? "מציג רק מי שלא לקח" : "הסתר מי שכבר לקח"}
          </button>
          <button className="btn ghost small" onClick={onAdd}>
            + הזמנה
          </button>
          <a
            className="phone-status"
            href="tel:+972772292731"
            style={{ marginInlineStart: "auto", textDecoration: "none" }}
            title="הזמנה בטלפון: הקש 1 לרמות א׳, 2 לרמות ג׳, 3 לסנהדריה, ואז כמות ושם"
          >
            <span className={"dot" + (ivrActive ? " on" : "")} />
            קליטה טלפונית: {ivrActive ? "פעיל" : "ממתין"} · {PHONE_NUMBER}
          </a>
        </div>
      </div>

      <div className="card">
        {list.length === 0 ? (
          <div className="empty">אין הזמנות להצגה</div>
        ) : (
          <>
            <div className="orders-table-wrap table-scroll">
              <table className="data">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>לקח?</th>
                    <th>שם המזמין</th>
                    <th className="num">טלפון</th>
                    <th>שכונה</th>
                    <th className="num">כמות</th>
                    <th>מקור</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((o) => (
                    <tr key={o.id} className={o.taken ? "done-row" : ""} style={o.taken ? { opacity: 0.55 } : undefined}>
                      <td>
                        <input
                          type="checkbox"
                          className="chk"
                          checked={!!o.taken}
                          onChange={() => onToggle(o)}
                          title="סמן שלקח"
                        />
                      </td>
                      <td style={{ fontWeight: 600, textDecoration: o.taken ? "line-through" : undefined, color: o.taken ? "var(--muted)" : undefined }}>
                        {o.name}
                      </td>
                      <td className="num" style={{ direction: "ltr" }}>{o.phone || "—"}</td>
                      <td>
                        <span className="badge-n">
                          {NEIGHBORHOODS.find((n) => n.key === o.neighborhood)?.label ?? o.neighborhood}
                        </span>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>{fmtNum(o.quantity)}</td>
                      <td>
                        <span title={sourceLabel[o.source] ?? o.source}>{o.source === "phone" ? "📞" : "✎"}</span>
                      </td>
                      <td>
                        <button className="btn danger small" onClick={() => onDelete(o)}>
                          מחק
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="order-cards">
              {list.map((o) => (
                <div className={"order-row" + (o.taken ? " done" : "")} key={o.id}>
                  <input
                    type="checkbox"
                    className="chk"
                    checked={!!o.taken}
                    onChange={() => onToggle(o)}
                  />
                  <div className="who">
                    <div className="nm">{o.name}</div>
                    <div className="ph">
                      {o.phone || "—"} · {NEIGHBORHOODS.find((n) => n.key === o.neighborhood)?.label} ·{" "}
                      {sourceLabel[o.source] ?? o.source}
                    </div>
                  </div>
                  <span className="qty">{fmtNum(o.quantity)}</span>
                  <button className="btn danger small" onClick={() => onDelete(o)}>
                    מחק
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="sticky-bar">
        <div className="sb-item">
          <span className="lbl">שכונה</span>
          <span className="val" style={{ fontSize: 16 }}>{nbLabel}</span>
        </div>
        <div className="sb-item">
          <span className="lbl">סה״כ הזמנות</span>
          <span className="val">{fmtNum(list.length)}</span>
        </div>
        <div className="sb-item">
          <span className="lbl">סה״כ כמות הדסים</span>
          <span className="val">{fmtNum(totalQty)}</span>
        </div>
        <div className="sb-item">
          <span className="lbl">נותר לחלק</span>
          <span className="val" style={{ color: pendingQty > 0 ? "var(--bad-ink)" : "var(--green)" }}>
            {fmtNum(pendingQty)}
          </span>
        </div>
      </div>
    </>
  );
}

/* ---------- Modal & forms ---------- */

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

function DeliveryForm({ onSubmit }: { onSubmit: (quantity: number, date: string) => Promise<boolean> }) {
  const [quantity, setQuantity] = useState("");
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Number(quantity);
    if (!Number.isFinite(q) || q < 1) return;
    setBusy(true);
    await onSubmit(q, date);
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <div className="field">
        <label>כמות הדסים שהגיעה</label>
        <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} autoFocus required />
      </div>
      <div className="field">
        <label>תאריך</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}

function AgentForm({ onSubmit }: { onSubmit: (name: string, allocated: number) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [allocated, setAllocated] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await onSubmit(name.trim(), Number(allocated) || 0);
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <div className="field">
        <label>שם הסוכן</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </div>
      <div className="field">
        <label>כמות שהוזמנה (שויך)</label>
        <input type="number" min={0} value={allocated} onChange={(e) => setAllocated(e.target.value)} />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}

function OrderForm({
  defaultNeighborhood,
  onSubmit,
}: {
  defaultNeighborhood: string;
  onSubmit: (name: string, phone: string, neighborhood: string, quantity: number) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [neighborhood, setNeighborhood] = useState(defaultNeighborhood);
  const [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await onSubmit(name.trim(), phone.trim(), neighborhood, Number(quantity) || 1);
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <div className="field">
        <label>שם המזמין</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </div>
      <div className="field">
        <label>טלפון</label>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="field">
        <label>שכונה</label>
        <select value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)}>
          {NEIGHBORHOODS.map((n) => (
            <option key={n.key} value={n.key}>
              {n.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>כמות</label>
        <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}

function PickupForm({ agent, onSubmit }: { agent: Agent; onSubmit: (taken: number) => Promise<boolean> }) {
  const [taken, setTaken] = useState(String(agent.taken));
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await onSubmit(Math.max(0, Number(taken) || 0));
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <p className="muted" style={{ marginTop: 0 }}>
        הוזמן: {fmtNum(agent.allocated)} · לקח עד עכשיו: {fmtNum(agent.taken)}
      </p>
      <div className="field">
        <label>סה״כ נלקח בפועל</label>
        <input type="number" min={0} value={taken} onChange={(e) => setTaken(e.target.value)} autoFocus required />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}

function PaymentForm({ agent, onSubmit }: { agent: Agent; onSubmit: (add: number) => Promise<boolean> }) {
  const [add, setAdd] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = Number(add);
    if (!Number.isFinite(v) || v < 0) return;
    setBusy(true);
    await onSubmit(v);
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <p className="muted" style={{ marginTop: 0 }}>
        שילם עד עכשיו: {money(agent.paid)}
      </p>
      <div className="field">
        <label>סכום שהתקבל עכשיו (₪)</label>
        <input type="number" min={0} value={add} onChange={(e) => setAdd(e.target.value)} autoFocus required />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}
