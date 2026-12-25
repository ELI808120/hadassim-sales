"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { NEIGHBORHOODS } from "@/lib/neighborhoods";
import PhoneHelp, { PHONE_NUMBER } from "@/components/phone-help";

type Agent = { id: number; name: string; phone: string; allocated: number; taken: number; paid: number; notes: string };
type Order = {
  id: number;
  name: string;
  phone: string;
  neighborhood: string;
  quantity: number;
  source: string;
  taken: number;
  notes: string;
  created_at: string;
};
type Delivery = { id: number; quantity: number; delivered_at: string; notes: string; created_at: string };
type Tx = { id: number; agent_id: number; kind: string; amount: number; notes: string; created_at: string };
type Admin = { email: string; fixed: boolean };
type Data = {
  settings: { grower_total: number; price_per_unit: number; last_ivr_at: string | null };
  agents: Agent[];
  orders: Order[];
  deliveries: Delivery[];
  transactions: Tx[];
  admins: Admin[];
  me: string;
};

type Tab = "summary" | "agents" | "sales";
type Filter = "all" | "ramot_alef" | "ramot_gimel" | "sanhedria";

type ConfirmReq = { title: string; body: string; action: () => Promise<void> };
type ModalState =
  | null
  | { kind: "deliveryAdd" }
  | { kind: "deliveryEdit"; delivery: Delivery }
  | { kind: "agentAdd" }
  | { kind: "agentEdit"; agent: Agent }
  | { kind: "orderAdd"; neighborhood?: string }
  | { kind: "orderEdit"; order: Order }
  | { kind: "pickup"; agent: Agent }
  | { kind: "payment"; agent: Agent };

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
function nbLabel(key: string): string {
  return NEIGHBORHOODS.find((n) => n.key === key)?.label ?? key;
}
function short(text: string, max = 28): string {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export default function Dashboard({ adminEmail }: { adminEmail: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const hasData = useRef(false);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<Tab>("summary");
  const [modal, setModal] = useState<ModalState>(null);
  const [confirm, setConfirm] = useState<ConfirmReq | null>(null);
  const [undo, setUndo] = useState<{ text: string; restore: () => Promise<boolean> } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [orderStatus, setOrderStatus] = useState<"all" | "pending" | "taken">("all");
  const [orderSource, setOrderSource] = useState<"all" | "phone" | "manual">("all");
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [agentQuery, setAgentQuery] = useState("");
  const [agentStatus, setAgentStatus] = useState<"all" | "take" | "debt" | "closed">("all");
  const [agentSort, setAgentSort] = useState<"due" | "left" | "name">("due");

  const load = useCallback(async () => {
    if (hasData.current) setRefreshing(true);
    try {
      const res = await fetch("/api/admin/data", { cache: "no-store" });
      if (!res.ok) {
        if (!hasData.current) setError("אין הרשאה או שגיאה בטעינת הנתונים");
        return;
      }
      setError("");
      setData((await res.json()) as Data);
      hasData.current = true;
    } catch {
      if (!hasData.current) setError("שגיאת רשת, נסה לרענן");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // Keep data fresh: new phone orders and changes appear without a manual refresh.
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = setInterval(tick, 10000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [load]);

  useEffect(() => {
    return () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    };
  }, []);

  const flash = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(""), 2600);
  };

  const api = async (url: string, method: string, body?: unknown): Promise<boolean> => {
    try {
      const res = await fetch(url, {
        method,
        headers: body !== undefined ? { "content-type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        let text = "שגיאה בשמירה";
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) text = j.error;
        } catch {
          // keep default text
        }
        flash(text);
        return false;
      }
      await load();
      return true;
    } catch {
      flash("שגיאת רשת");
      return false;
    }
  };

  const startUndo = (text: string, restore: () => Promise<boolean>) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo({ text, restore });
    undoTimer.current = setTimeout(() => setUndo(null), 9000);
  };

  const doRestore = async () => {
    if (!undo) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    const ok = await undo.restore();
    if (ok) {
      setUndo(null);
      flash("הפריט שוחזר");
    }
  };

  const askConfirm = (title: string, body: string, action: () => Promise<void>) => {
    setConfirm({ title, body, action });
  };

  if (error) return <div className="wrap"><div className="msg err">{error}</div></div>;
  if (!data) {
    return (
      <div className="splash">
        <div className="splash-brand">מכירת הדסים</div>
        <div className="spinner" aria-label="טוען" />
      </div>
    );
  }

  const price = data.settings.price_per_unit;
  const growerTotal = data.settings.grower_total;
  const sumAllocated = data.agents.reduce((a, x) => a + x.allocated, 0);
  const sumTaken = data.agents.reduce((a, x) => a + x.taken, 0);
  const sumDue = data.agents.reduce((a, x) => a + x.allocated * price, 0);
  const sumPaid = data.agents.reduce((a, x) => a + x.paid, 0);
  const ordersTotal = data.orders.reduce((a, x) => a + x.quantity, 0);
  const ordersTaken = data.orders.filter((o) => o.taken).reduce((a, x) => a + x.quantity, 0);
  const ivrActive = !!data.settings.last_ivr_at;

  const openSales = (f: Filter) => {
    setFilter(f);
    setTab("sales");
  };

  /* ---------- delete handlers (with undo) ---------- */

  const deleteDelivery = (d: Delivery) => {
    askConfirm(
      "מחיקת משלוח",
      `למחוק את המשלוח של ${fmtNum(d.quantity)} הדסים מתאריך ${fmtDate(d.delivered_at)}? הסכום יורד מכלל ההדסים מהמגדל.`,
      async () => {
        if (await api(`/api/admin/deliveries?id=${d.id}`, "DELETE")) {
          startUndo("המשלוח נמחק", () =>
            api("/api/admin/deliveries", "POST", {
              quantity: d.quantity,
              delivered_at: d.delivered_at,
              notes: d.notes,
            })
          );
        }
      }
    );
  };

  const deleteAgent = (a: Agent) => {
    const txCount = data.transactions.filter((t) => t.agent_id === a.id).length;
    askConfirm(
      "מחיקת סוכן",
      `למחוק את הסוכן "${a.name}"? פעולה זו תמחק גם ${txCount} תנועות איסוף/תשלום שלו ואי אפשר לשחזר אותן.`,
      async () => {
        if (await api(`/api/admin/agents/${a.id}`, "DELETE")) {
          startUndo(`הסוכן ${a.name} נמחק`, () =>
            api("/api/admin/agents", "POST", {
              name: a.name,
              phone: a.phone,
              allocated: a.allocated,
              taken: a.taken,
              paid: a.paid,
              notes: a.notes,
            })
          );
        }
      }
    );
  };

  const deleteTx = (tx: Tx, agent: Agent) => {
    askConfirm(
      "מחיקת תנועה",
      `למחוק ${tx.kind === "pickup" ? "איסוף" : "תשלום"} של ${tx.kind === "pickup" ? fmtNum(tx.amount) : money(tx.amount)} אצל ${agent.name}? הסכום יורד מהסיכום של הסוכן.`,
      async () => {
        if (await api(`/api/admin/transactions/${tx.id}`, "DELETE")) {
          startUndo("התנועה נמחקה", () =>
            api(`/api/admin/agents/${agent.id}/transactions`, "POST", {
              kind: tx.kind,
              amount: tx.amount,
              notes: tx.notes,
            })
          );
        }
      }
    );
  };

  const deleteOrder = (o: Order) => {
    askConfirm(
      "מחיקת הזמנה",
      `למחוק את ההזמנה של "${o.name}" (${fmtNum(o.quantity)} הדסים, ${nbLabel(o.neighborhood)})?`,
      async () => {
        if (await api(`/api/admin/orders/${o.id}`, "DELETE")) {
          startUndo("ההזמנה נמחקה", () =>
            api("/api/admin/orders", "POST", {
              name: o.name,
              phone: o.phone,
              neighborhood: o.neighborhood,
              quantity: o.quantity,
              notes: o.notes,
              source: o.source,
              taken: o.taken,
            })
          );
        }
      }
    );
  };

  const deleteAdmin = (email: string) => {
    askConfirm("הסרת מנהל", `להסיר את ${email} מרשימת המנהלים?`, async () => {
      if (await api(`/api/admin/admins/${encodeURIComponent(email)}`, "DELETE")) flash("המנהל הוסר");
    });
  };

  const quickAction =
    tab === "agents" ? (
      <button className="btn small" onClick={() => setModal({ kind: "deliveryAdd" })}>
        + קליטה מהמגדל
      </button>
    ) : (
      <button className="btn small" onClick={() => setModal({ kind: "orderAdd" })}>
        + הזמנה חדשה
      </button>
    );

  const agentTx = modal?.kind === "agentEdit"
    ? data.transactions.filter((t) => t.agent_id === modal.agent.id)
    : [];

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <div className="brand">
            מכירת הדסים
            {refreshing && <span className="spinner tiny" aria-label="מתעדכן" />}
          </div>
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

            <PhoneHelp compact />
            <AdminsCard
              admins={data.admins}
              me={data.me || adminEmail}
              onAdd={async (email) => {
                const ok = await api("/api/admin/admins", "POST", { email });
                if (ok) flash("המנהל נוסף");
                return ok;
              }}
              onRemove={deleteAdmin}
            />
          </>
        )}

        {tab === "agents" && (
          <AgentsTab
            data={data}
            price={price}
            growerTotal={growerTotal}
            agentQuery={agentQuery}
            setAgentQuery={setAgentQuery}
            agentStatus={agentStatus}
            setAgentStatus={setAgentStatus}
            agentSort={agentSort}
            setAgentSort={setAgentSort}
            onAddDelivery={() => setModal({ kind: "deliveryAdd" })}
            onEditDelivery={(d) => setModal({ kind: "deliveryEdit", delivery: d })}
            onDeleteDelivery={deleteDelivery}
            onAddAgent={() => setModal({ kind: "agentAdd" })}
            onEditAgent={(a) => setModal({ kind: "agentEdit", agent: a })}
            onDeleteAgent={deleteAgent}
            onPickup={(a) => setModal({ kind: "pickup", agent: a })}
            onPayment={(a) => setModal({ kind: "payment", agent: a })}
            onSetPrice={async (v) => {
              if (await api("/api/admin/settings", "PUT", { price_per_unit: v })) flash("המחיר נשמר");
            }}
          />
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
            orderStatus={orderStatus}
            setOrderStatus={setOrderStatus}
            orderSource={orderSource}
            setOrderSource={setOrderSource}
            onlyNotes={onlyNotes}
            setOnlyNotes={setOnlyNotes}
            ivrActive={ivrActive}
            onToggle={async (o) => {
              await api(`/api/admin/orders/${o.id}`, "PATCH", { taken: o.taken ? 0 : 1 });
            }}
            onEdit={(o) => setModal({ kind: "orderEdit", order: o })}
            onDelete={deleteOrder}
            onAdd={() => setModal({ kind: "orderAdd", neighborhood: filter !== "all" ? filter : undefined })}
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

      {undo && (
        <div className="undo-toast">
          <span>{undo.text}</span>
          <button className="btn small" onClick={() => void doRestore()}>
            שחזר
          </button>
          <button className="btn ghost small" onClick={() => setUndo(null)}>
            סגור
          </button>
        </div>
      )}

      {modal?.kind === "deliveryAdd" && (
        <Modal title="קליטת משלוח מהמגדל" onClose={() => setModal(null)}>
          <DeliveryForm
            onSubmit={async (quantity, date, notes) => {
              const ok = await api("/api/admin/deliveries", "POST", { quantity, delivered_at: date, notes });
              if (ok) {
                setModal(null);
                flash("המשלוח נרשם");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "deliveryEdit" && (
        <Modal title="עריכת משלוח" onClose={() => setModal(null)}>
          <DeliveryForm
            initial={modal.delivery}
            onSubmit={async (quantity, date, notes) => {
              const ok = await api(`/api/admin/deliveries?id=${modal.delivery.id}`, "PATCH", {
                quantity,
                delivered_at: date,
                notes,
              });
              if (ok) {
                setModal(null);
                flash("המשלוח עודכן");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "agentAdd" && (
        <Modal title="הוספת סוכן" onClose={() => setModal(null)}>
          <AgentForm
            onSubmit={async (name, phone, allocated, notes) => {
              const ok = await api("/api/admin/agents", "POST", { name, phone, allocated, notes });
              if (ok) {
                setModal(null);
                flash("הסוכן נוסף");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "agentEdit" && (
        <Modal title={`עריכת סוכן — ${modal.agent.name}`} onClose={() => setModal(null)}>
          <AgentForm
            initial={modal.agent}
            onSubmit={async (name, phone, allocated, notes) => {
              const ok = await api(`/api/admin/agents/${modal.agent.id}`, "PATCH", {
                name,
                phone,
                allocated,
                notes,
              });
              if (ok) {
                setModal(null);
                flash("הסוכן עודכן");
              }
              return ok;
            }}
          />
          <div className="tx-history">
            <div className="tx-title">תנועות אחרונות</div>
            {agentTx.length === 0 ? (
              <div className="muted">אין תנועות עדיין</div>
            ) : (
              agentTx.map((tx) => (
                <div className="tx-row" key={tx.id}>
                  <span className="pill">
                    {tx.kind === "pickup" ? "איסוף" : "תשלום"}
                  </span>
                  <span className="num" style={{ fontWeight: 600 }}>
                    {tx.kind === "pickup" ? fmtNum(tx.amount) : money(tx.amount)}
                  </span>
                  <span className="muted" style={{ flex: 1 }}>
                    {tx.notes ? tx.notes : "—"} · {fmtDate(tx.created_at)}
                  </span>
                  <button className="btn danger small" onClick={() => deleteTx(tx, modal.agent)}>
                    מחק
                  </button>
                </div>
              ))
            )}
          </div>
        </Modal>
      )}

      {modal?.kind === "orderAdd" && (
        <Modal title="הזמנה חדשה" onClose={() => setModal(null)}>
          <OrderForm
            defaultNeighborhood={modal.neighborhood ?? (filter !== "all" ? filter : "ramot_alef")}
            onSubmit={async (name, phone, neighborhood, quantity, notes) => {
              const ok = await api("/api/admin/orders", "POST", { name, phone, neighborhood, quantity, notes });
              if (ok) {
                setModal(null);
                flash("ההזמנה נוספה");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "orderEdit" && (
        <Modal title={`עריכת הזמנה — ${modal.order.name}`} onClose={() => setModal(null)}>
          <OrderForm
            initial={modal.order}
            onSubmit={async (name, phone, neighborhood, quantity, notes) => {
              const ok = await api(`/api/admin/orders/${modal.order.id}`, "PATCH", {
                name,
                phone,
                neighborhood,
                quantity,
                notes,
              });
              if (ok) {
                setModal(null);
                flash("ההזמנה עודכנה");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "pickup" && (
        <Modal title={`עדכון איסוף — ${modal.agent.name}`} onClose={() => setModal(null)}>
          <TxForm
            agent={modal.agent}
            kind="pickup"
            onSubmitNotesHint=""
            onSubmit={async (amount, notes) => {
              const ok = await api(`/api/admin/agents/${modal.agent.id}/transactions`, "POST", {
                kind: "pickup",
                amount,
                notes,
              });
              if (ok) {
                setModal(null);
                flash("האיסוף נרשם");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {modal?.kind === "payment" && (
        <Modal title={`עדכון תשלום — ${modal.agent.name}`} onClose={() => setModal(null)}>
          <TxForm
            agent={modal.agent}
            kind="payment"
            onSubmitNotesHint=""
            onSubmit={async (amount, notes) => {
              const ok = await api(`/api/admin/agents/${modal.agent.id}/transactions`, "POST", {
                kind: "payment",
                amount,
                notes,
              });
              if (ok) {
                setModal(null);
                flash("התשלום נרשם");
              }
              return ok;
            }}
          />
        </Modal>
      )}

      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)} top>
          <p style={{ margin: "0 0 4px", lineHeight: 1.6 }}>{confirm.body}</p>
          <div className="modal-actions">
            <button
              className="btn danger-outline"
              onClick={async () => {
                const action = confirm.action;
                setConfirm(null);
                await action();
              }}
            >
              מחק
            </button>
            <button className="btn ghost" onClick={() => setConfirm(null)}>
              ביטול
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- Admins ---------- */

function AdminsCard({
  admins,
  me,
  onAdd,
  onRemove,
}: {
  admins: Admin[];
  me: string;
  onAdd: (email: string) => Promise<boolean>;
  onRemove: (email: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    const ok = await onAdd(email.trim());
    if (ok) setEmail("");
    setBusy(false);
  };
  return (
    <div className="card">
      <div className="card-head">
        <h2>מנהלים</h2>
        <span className="muted">רק מי שכאן יכול להיכנס לאתר</span>
      </div>
      <div className="admin-list">
        {admins.map((a) => (
          <div className="admin-row" key={a.email}>
            <span dir="ltr">{a.email}</span>
            {a.email === me && <span className="pill ok">אתה</span>}
            {a.fixed ? (
              <span className="pill">מוגדר במערכת</span>
            ) : (
              <button className="btn danger small" onClick={() => onRemove(a.email)}>
                הסר
              </button>
            )}
          </div>
        ))}
      </div>
      <form className="row" onSubmit={submit} style={{ marginTop: 12 }}>
        <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 200 }}>
          <label>הוספת מנהל לפי כתובת מייל</label>
          <input
            type="email"
            dir="ltr"
            placeholder="name@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <button className="btn" type="submit" disabled={busy}>
          הוסף מנהל
        </button>
      </form>
      <p className="muted" style={{ marginBottom: 0, marginTop: 8 }}>
        המנהל צריך להתחבר עם אותו מייל של Google.
      </p>
    </div>
  );
}

/* ---------- Agents tab ---------- */

function AgentsTab({
  data,
  price,
  growerTotal,
  agentQuery,
  setAgentQuery,
  agentStatus,
  setAgentStatus,
  agentSort,
  setAgentSort,
  onAddDelivery,
  onEditDelivery,
  onDeleteDelivery,
  onAddAgent,
  onEditAgent,
  onDeleteAgent,
  onPickup,
  onPayment,
  onSetPrice,
}: {
  data: Data;
  price: number;
  growerTotal: number;
  agentQuery: string;
  setAgentQuery: (q: string) => void;
  agentStatus: "all" | "take" | "debt" | "closed";
  setAgentStatus: (s: "all" | "take" | "debt" | "closed") => void;
  agentSort: "due" | "left" | "name";
  setAgentSort: (s: "due" | "left" | "name") => void;
  onAddDelivery: () => void;
  onEditDelivery: (d: Delivery) => void;
  onDeleteDelivery: (d: Delivery) => void;
  onAddAgent: () => void;
  onEditAgent: (a: Agent) => void;
  onDeleteAgent: (a: Agent) => void;
  onPickup: (a: Agent) => void;
  onPayment: (a: Agent) => void;
  onSetPrice: (v: number) => void;
}) {
  const lastDelivery = data.deliveries[0]?.delivered_at ?? "";

  const rows = useMemo(() => {
    const q = agentQuery.trim();
    const list = data.agents.filter((a) => {
      const leftTake = a.allocated - a.taken;
      const leftPay = a.allocated * price - a.paid;
      if (agentStatus === "take" && leftTake <= 0) return false;
      if (agentStatus === "debt" && leftPay <= 0) return false;
      if (agentStatus === "closed" && (leftTake > 0 || leftPay > 0)) return false;
      if (q && !a.name.includes(q) && !a.phone.includes(q) && !a.notes.includes(q)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (agentSort === "name") return a.name.localeCompare(b.name, "he");
      if (agentSort === "left") return b.allocated - b.taken - (a.allocated - a.taken);
      return b.allocated * price - b.paid - (a.allocated * price - a.paid);
    });
  }, [data.agents, agentQuery, agentStatus, agentSort, price]);

  const sumAllocated = rows.reduce((a, x) => a + x.allocated, 0);
  const sumTaken = rows.reduce((a, x) => a + x.taken, 0);
  const sumDue = rows.reduce((a, x) => a + x.allocated * price, 0);
  const sumPaid = rows.reduce((a, x) => a + x.paid, 0);

  return (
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
                  if (Number.isFinite(v) && v >= 0 && v !== price) void onSetPrice(v);
                }}
              />{" "}
              ₪
            </div>
          </div>
          <button className="btn ghost small" onClick={onAddDelivery}>
            + הוספת משלוח
          </button>
        </div>

        {data.deliveries.length === 0 ? (
          <div className="empty">אין משלוחים עדיין</div>
        ) : (
          <div className="delivery-list">
            {data.deliveries.map((d) => (
              <div className="delivery-row" key={d.id}>
                <span className="num" style={{ fontWeight: 700 }}>{fmtNum(d.quantity)}</span>
                <span className="muted">{fmtDate(d.delivered_at)}</span>
                <span className="delivery-note" title={d.notes || ""}>
                  {d.notes ? "📝 " + short(d.notes, 40) : ""}
                </span>
                <span className="delivery-actions">
                  <button className="btn ghost small" onClick={() => onEditDelivery(d)}>
                    ערוך
                  </button>
                  <button className="btn danger small" onClick={() => onDeleteDelivery(d)}>
                    מחק
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>סוכנים</h2>
          <button className="btn ghost small" onClick={onAddAgent}>
            + הוספת סוכן
          </button>
        </div>

        <div className="controls">
          <input
            className="search"
            type="search"
            placeholder="חפש לפי שם, טלפון או הערה..."
            value={agentQuery}
            onChange={(e) => setAgentQuery(e.target.value)}
          />
          <div className="segmented">
            {(
              [
                ["all", "הכל"],
                ["take", "יש יתרה לקחת"],
                ["debt", "יש חוב כספי"],
                ["closed", "סגור"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} className={agentStatus === k ? "active" : ""} onClick={() => setAgentStatus(k)}>
                {label}
              </button>
            ))}
          </div>
          <select
            className="sort-select"
            value={agentSort}
            onChange={(e) => setAgentSort(e.target.value as "due" | "left" | "name")}
            aria-label="מיון"
          >
            <option value="due">מיון: יתרה לתשלום</option>
            <option value="left">מיון: נותר לקחת</option>
            <option value="name">מיון: שם</option>
          </select>
        </div>

        {rows.length === 0 ? (
          <div className="empty">{data.agents.length === 0 ? "אין סוכנים עדיין" : "אין סוכנים שתואמים לסינון"}</div>
        ) : (
          <div className="table-scroll agents-table-wrap">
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
                  <th>הערות</th>
                  <th>פעולות</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const leftTake = a.allocated - a.taken;
                  const due = a.allocated * price;
                  const leftPay = due - a.paid;
                  return (
                    <tr key={a.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{a.name}</div>
                        {a.phone && (
                          <div className="muted" style={{ direction: "ltr", fontSize: 12 }}>{a.phone}</div>
                        )}
                      </td>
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
                      <td className="note-cell" title={a.notes || ""}>
                        {a.notes ? short(a.notes, 22) : <span className="muted">—</span>}
                      </td>
                      <td>
                        <button className="btn ghost small" onClick={() => onPickup(a)}>
                          איסוף
                        </button>{" "}
                        <button className="btn ghost small" onClick={() => onPayment(a)}>
                          תשלום
                        </button>{" "}
                        <button className="btn ghost small" onClick={() => onEditAgent(a)}>
                          ערוך
                        </button>{" "}
                        <button className="btn danger small" onClick={() => onDeleteAgent(a)}>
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
                  <th></th>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {rows.length > 0 && (
          <div className="agents-cards">
            {rows.map((a) => {
              const leftTake = a.allocated - a.taken;
              const due = a.allocated * price;
              const leftPay = due - a.paid;
              return (
                <div className="agent-card" key={a.id}>
                  <div className="ac-head">
                    <div>
                      <div className="nm">{a.name}</div>
                      {a.phone && <div className="ph">{a.phone}</div>}
                    </div>
                    <div className="ac-pills">
                      {leftTake > 0 ? (
                        <span className="pill warn">נותר לקחת {fmtNum(leftTake)}</span>
                      ) : (
                        <span className="pill ok">נאסף ✓</span>
                      )}
                      {leftPay > 0 ? (
                        <span className="pill bad">חוב {money(leftPay)}</span>
                      ) : (
                        <span className="pill ok">שולם ✓</span>
                      )}
                    </div>
                  </div>
                  <div className="ac-grid">
                    <div>
                      <span className="lbl">הוזמן</span>
                      <b>{fmtNum(a.allocated)}</b>
                    </div>
                    <div>
                      <span className="lbl">נלקח</span>
                      <b>{fmtNum(a.taken)}</b>
                    </div>
                    <div>
                      <span className="lbl">לתשלום</span>
                      <b>{money(due)}</b>
                    </div>
                    <div>
                      <span className="lbl">שולם</span>
                      <b>{money(a.paid)}</b>
                    </div>
                  </div>
                  {a.notes && <div className="ac-notes">📝 {a.notes}</div>}
                  <div className="ac-actions">
                    <button className="btn ghost small" onClick={() => onPickup(a)}>
                      איסוף
                    </button>
                    <button className="btn ghost small" onClick={() => onPayment(a)}>
                      תשלום
                    </button>
                    <button className="btn ghost small" onClick={() => onEditAgent(a)}>
                      ערוך
                    </button>
                    <details className="row-menu">
                      <summary>⋯</summary>
                      <div className="row-menu-items">
                        <button className="btn danger small" onClick={() => onDeleteAgent(a)}>
                          מחק סוכן
                        </button>
                      </div>
                    </details>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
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
  orderStatus,
  setOrderStatus,
  orderSource,
  setOrderSource,
  onlyNotes,
  setOnlyNotes,
  ivrActive,
  onToggle,
  onEdit,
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
  orderStatus: "all" | "pending" | "taken";
  setOrderStatus: (s: "all" | "pending" | "taken") => void;
  orderSource: "all" | "phone" | "manual";
  setOrderSource: (s: "all" | "phone" | "manual") => void;
  onlyNotes: boolean;
  setOnlyNotes: (v: boolean) => void;
  ivrActive: boolean;
  onToggle: (o: Order) => Promise<void>;
  onEdit: (o: Order) => void;
  onDelete: (o: Order) => void;
  onAdd: () => void;
}) {
  const sourceLabel: Record<string, string> = { phone: "טלפון", web: "אתר", manual: "ידני" };

  const list = useMemo(() => {
    const q = query.trim();
    return orders.filter((o) => {
      if (filter !== "all" && o.neighborhood !== filter) return false;
      if (onlyPending && o.taken) return false;
      if (orderStatus === "pending" && o.taken) return false;
      if (orderStatus === "taken" && !o.taken) return false;
      if (orderSource !== "all") {
        if (orderSource === "phone" && o.source !== "phone") return false;
        if (orderSource === "manual" && o.source === "phone") return false;
      }
      if (onlyNotes && !o.notes) return false;
      if (q && !o.name.includes(q) && !o.phone.includes(q) && !o.notes.includes(q)) return false;
      return true;
    });
  }, [orders, filter, query, onlyPending, orderStatus, orderSource, onlyNotes]);

  const totalQty = list.reduce((a, x) => a + x.quantity, 0);
  const pendingQty = list.filter((o) => !o.taken).reduce((a, x) => a + x.quantity, 0);
  const nbName = filter === "all" ? "כל השכונות" : nbLabel(filter);

  return (
    <>
      <div className="card">
        <div className="controls">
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
            placeholder="חפש לפי שם, טלפון או הערה..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="filter-select"
            value={orderStatus}
            onChange={(e) => setOrderStatus(e.target.value as "all" | "pending" | "taken")}
            aria-label="סטטוס איסוף"
          >
            <option value="all">איסוף: הכל</option>
            <option value="pending">טרם נאסף</option>
            <option value="taken">נאסף</option>
          </select>
          <select
            className="filter-select"
            value={orderSource}
            onChange={(e) => setOrderSource(e.target.value as "all" | "phone" | "manual")}
            aria-label="מקור"
          >
            <option value="all">מקור: הכל</option>
            <option value="phone">טלפון</option>
            <option value="manual">ידני</option>
          </select>
          <button
            className={"toggle-btn" + (onlyNotes ? " on" : "")}
            onClick={() => setOnlyNotes(!onlyNotes)}
          >
            📝 רק עם הערות
          </button>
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
                    <th>הערות</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((o) => (
                    <tr key={o.id} style={o.taken ? { opacity: 0.55 } : undefined}>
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
                        <span className="badge-n">{nbLabel(o.neighborhood)}</span>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>{fmtNum(o.quantity)}</td>
                      <td>
                        <span title={sourceLabel[o.source] ?? o.source}>{o.source === "phone" ? "📞" : "✎"}</span>
                      </td>
                      <td className="note-cell">
                        {o.notes ? (
                          <button className="note-tag" title={o.notes} onClick={() => onEdit(o)}>
                            📝 {short(o.notes, 18)}
                          </button>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <button className="btn ghost small" onClick={() => onEdit(o)}>
                          ערוך
                        </button>{" "}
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
                  <div className="who" onClick={() => onEdit(o)}>
                    <div className="nm">{o.name}</div>
                    <div className="ph">
                      {o.phone || "—"} · {nbLabel(o.neighborhood)} · {sourceLabel[o.source] ?? o.source}
                    </div>
                    {o.notes && <div className="ph">📝 {o.notes}</div>}
                  </div>
                  <span className="qty">{fmtNum(o.quantity)}</span>
                  <details className="row-menu">
                    <summary>⋯</summary>
                    <div className="row-menu-items">
                      <button className="btn ghost small" onClick={() => onEdit(o)}>
                        ערוך
                      </button>
                      <button className="btn danger small" onClick={() => onDelete(o)}>
                        מחק
                      </button>
                    </div>
                  </details>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="sticky-bar">
        <div className="sb-item">
          <span className="lbl">שכונה</span>
          <span className="val" style={{ fontSize: 16 }}>{nbName}</span>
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

function Modal({
  title,
  children,
  onClose,
  top = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  top?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className={"overlay" + (top ? " top" : "")} onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

function DeliveryForm({
  initial,
  onSubmit,
}: {
  initial?: Delivery;
  onSubmit: (quantity: number, date: string, notes: string) => Promise<boolean>;
}) {
  const [quantity, setQuantity] = useState(initial ? String(initial.quantity) : "");
  const [date, setDate] = useState(initial?.delivered_at ?? today());
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Number(quantity);
    if (!Number.isFinite(q) || q < 1) return;
    setBusy(true);
    await onSubmit(q, date, notes.trim());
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
      <div className="field">
        <label>הערות (רמת הידור, תנאי הובלה…)</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}

function AgentForm({
  initial,
  onSubmit,
}: {
  initial?: Agent;
  onSubmit: (name: string, phone: string, allocated: number, notes: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [allocated, setAllocated] = useState(initial ? String(initial.allocated) : "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await onSubmit(name.trim(), phone.trim(), Number(allocated) || 0, notes.trim());
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <div className="field">
        <label>שם הסוכן</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </div>
      <div className="field">
        <label>טלפון</label>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="field">
        <label>כמות שהוזמנה (שויך)</label>
        <input type="number" min={0} value={allocated} onChange={(e) => setAllocated(e.target.value)} />
      </div>
      <div className="field">
        <label>הערות (הסכמות, אופן תשלום…)</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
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
  initial,
  onSubmit,
}: {
  defaultNeighborhood?: string;
  initial?: Order;
  onSubmit: (name: string, phone: string, neighborhood: string, quantity: number, notes: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [neighborhood, setNeighborhood] = useState(initial?.neighborhood ?? defaultNeighborhood ?? "ramot_alef");
  const [quantity, setQuantity] = useState(initial ? String(initial.quantity) : "1");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await onSubmit(name.trim(), phone.trim(), neighborhood, Number(quantity) || 1, notes.trim());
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
      <div className="field">
        <label>הערות (להשאיר אצל השכן, לבקש ברור…)</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}

function TxForm({
  agent,
  kind,
  onSubmit,
}: {
  agent: Agent;
  kind: "pickup" | "payment";
  onSubmitNotesHint?: string;
  onSubmit: (amount: number, notes: string) => Promise<boolean>;
}) {
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = Number(amount);
    if (!Number.isFinite(v) || v <= 0) return;
    setBusy(true);
    await onSubmit(v, notes.trim());
    setBusy(false);
  };
  const isPickup = kind === "pickup";
  return (
    <form onSubmit={save}>
      <p className="muted" style={{ marginTop: 0 }}>
        הוזמן: {fmtNum(agent.allocated)} · לקח עד עכשיו: {fmtNum(agent.taken)} · שילם עד עכשיו: {money(agent.paid)}
      </p>
      <div className="field">
        <label>{isPickup ? "כמה הדסים לקח עכשיו" : "סכום שהתקבל עכשיו (₪)"}</label>
        <input type="number" min={isPickup ? 1 : 1} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus required />
      </div>
      <div className="field">
        <label>הערה לתנועה (לא חובה)</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור
        </button>
      </div>
    </form>
  );
}
