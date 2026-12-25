"use client";

import { useCallback, useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { NEIGHBORHOODS } from "@/lib/neighborhoods";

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
type Data = {
  settings: { grower_total: number; price_per_unit: number };
  agents: Agent[];
  orders: Order[];
};

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}
function money(n: number): string {
  return "₪" + fmt(Math.round(n * 100) / 100);
}

export default function Dashboard({ adminEmail }: { adminEmail: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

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
    setTimeout(() => setMsg(""), 2500);
  };

  const saveSetting = async (patch: Record<string, number>) => {
    const res = await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return flash("שגיאה בשמירה");
    await load();
    flash("נשמר");
  };

  if (error) return <div className="wrap"><div className="msg err">{error}</div></div>;
  if (!data) return <div className="wrap"><p className="note">טוען…</p></div>;

  const price = data.settings.price_per_unit;
  const sumAllocated = data.agents.reduce((a, x) => a + x.allocated, 0);
  const sumTaken = data.agents.reduce((a, x) => a + x.taken, 0);
  const sumDue = data.agents.reduce((a, x) => a + x.allocated * price, 0);
  const sumPaid = data.agents.reduce((a, x) => a + x.paid, 0);
  const ordersTotal = data.orders.reduce((a, x) => a + x.quantity, 0);
  const ordersTaken = data.orders.filter((o) => o.taken).reduce((a, x) => a + x.quantity, 0);

  return (
    <div className="wrap">
      <div className="topbar">
        <div>
          <h1>מכירת הדסים</h1>
          <div className="sub">{adminEmail || "מנהל"}</div>
        </div>
        <div className="row">
          <a className="btn ghost small" href="/order" target="_blank">טופס הזמנה</a>
          <UserButton />
        </div>
      </div>

      {msg && <div className="msg ok">{msg}</div>}

      <div className="card">
        <h2>המגדל והמחיר</h2>
        <div className="row">
          <SettingNum
            label="סך הדסים שהמגדל מביא השנה"
            value={data.settings.grower_total}
            onSave={(v) => saveSetting({ grower_total: v })}
          />
          <SettingNum
            label="מחיר ליחידה לסוכן (₪)"
            value={data.settings.price_per_unit}
            onSave={(v) => saveSetting({ price_per_unit: v })}
          />
        </div>
        <div className="stat-grid">
          <Stat label="סה״כ מהמגדל" value={fmt(data.settings.grower_total)} />
          <Stat label="שויך לסוכנים" value={fmt(sumAllocated)} />
          <Stat label="לקחו בפועל (סוכנים)" value={fmt(sumTaken)} />
          <Stat label="נשאר אצל המגדל" value={fmt(data.settings.grower_total - sumAllocated)} />
          <Stat label="סה״כ לתשלום מסוכנים" value={money(sumDue)} />
          <Stat label="שולם" value={money(sumPaid)} />
          <Stat label="נשאר לגבות" value={money(sumDue - sumPaid)} />
        </div>
      </div>

      <AgentsCard agents={data.agents} price={price} reload={load} flash={flash} />

      <OrdersCard orders={data.orders} total={ordersTotal} takenQty={ordersTaken} reload={load} flash={flash} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
    </div>
  );
}

function SettingNum({
  label,
  value,
  onSave,
}: {
  label: string;
  value: number;
  onSave: (v: number) => void;
}) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return (
    <div className="field">
      <label>{label}</label>
      <div className="row">
        <input
          type="number"
          min={0}
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => {
            if (Number(v) !== value) onSave(Number(v) || 0);
          }}
        />
      </div>
    </div>
  );
}

function AgentsCard({
  agents,
  price,
  reload,
  flash,
}: {
  agents: Agent[];
  price: number;
  reload: () => Promise<void>;
  flash: (t: string) => void;
}) {
  const [name, setName] = useState("");
  const [added, setAdded] = useState(0);
  const [taken, setTaken] = useState(0);
  const [paid, setPaid] = useState(0);

  const add = async () => {
    if (!name.trim()) return flash("נא להזין שם סוכן");
    const res = await fetch("/api/admin/agents", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, allocated: added, taken, paid }),
    });
    if (!res.ok) return flash("שגיאה בהוספה");
    setName("");
    setAdded(0);
    setTaken(0);
    setPaid(0);
    await reload();
    flash("הסוכן נוסף");
  };

  return (
    <div className="card">
      <h2>סוכנים</h2>
      <div className="row">
        <div className="field">
          <label>שם הסוכן</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="שם" />
        </div>
        <div className="field">
          <label>כמה לקח (שויך)</label>
          <input type="number" min={0} value={added} onChange={(e) => setAdded(Number(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label>לקח בפועל</label>
          <input type="number" min={0} value={taken} onChange={(e) => setTaken(Number(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label>שילם (₪)</label>
          <input type="number" min={0} value={paid} onChange={(e) => setPaid(Number(e.target.value) || 0)} />
        </div>
        <button className="btn" onClick={add}>הוסף סוכן</button>
      </div>

      {agents.length === 0 ? (
        <p className="note" style={{ marginTop: 12 }}>אין סוכנים עדיין.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>שם</th>
                <th className="num">שויך</th>
                <th className="num">בפועל לקח</th>
                <th className="num">נשאר לקחת</th>
                <th className="num">צריך לשלם</th>
                <th className="num">שילם</th>
                <th className="num">נשאר לשלם</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {agents.map((a) => (
                <AgentRow key={a.id} agent={a} price={price} reload={reload} flash={flash} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AgentRow({
  agent,
  price,
  reload,
  flash,
}: {
  agent: Agent;
  price: number;
  reload: () => Promise<void>;
  flash: (t: string) => void;
}) {
  const [allocated, setAllocated] = useState(String(agent.allocated));
  const [taken, setTaken] = useState(String(agent.taken));
  const [paid, setPaid] = useState(String(agent.paid));

  useEffect(() => {
    setAllocated(String(agent.allocated));
    setTaken(String(agent.taken));
    setPaid(String(agent.paid));
  }, [agent]);

  const patch = async (patchObj: Record<string, number>, isDelete = false) => {
    if (isDelete) {
      if (!confirm(`למחוק את ${agent.name}?`)) return;
      const res = await fetch(`/api/admin/agents/${agent.id}`, { method: "DELETE" });
      if (!res.ok) return flash("שגיאה במחיקה");
      await reload();
      return flash("נמחק");
    }
    const res = await fetch(`/api/admin/agents/${agent.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patchObj),
    });
    if (!res.ok) return flash("שגיאה בשמירה");
    await reload();
    flash("נשמר");
  };

  const due = agent.allocated * price;
  const leftToTake = agent.allocated - agent.taken;
  const leftToPay = due - agent.paid;

  return (
    <tr>
      <td>{agent.name}</td>
      <td className="num">
        <input
          type="number"
          min={0}
          value={allocated}
          onChange={(e) => setAllocated(e.target.value)}
          onBlur={() => Number(allocated) !== agent.allocated && patch({ allocated: Number(allocated) || 0 })}
        />
      </td>
      <td className="num">
        <input
          type="number"
          min={0}
          value={taken}
          onChange={(e) => setTaken(e.target.value)}
          onBlur={() => Number(taken) !== agent.taken && patch({ taken: Number(taken) || 0 })}
        />
      </td>
      <td className="num">
        <span className={"pill " + (leftToTake > 0 ? "warn" : "ok")}>{fmt(leftToTake)}</span>
      </td>
      <td className="num">{money(due)}</td>
      <td className="num">
        <input
          type="number"
          min={0}
          value={paid}
          onChange={(e) => setPaid(e.target.value)}
          onBlur={() => Number(paid) !== agent.paid && patch({ paid: Number(paid) || 0 })}
        />
      </td>
      <td className="num">
        <span className={"pill " + (leftToPay > 0 ? "bad" : "ok")}>{money(leftToPay)}</span>
      </td>
      <td className="num">
        <button className="btn danger small" onClick={() => patch({}, true)}>מחק</button>
      </td>
    </tr>
  );
}

function OrdersCard({
  orders,
  total,
  takenQty,
  reload,
  flash,
}: {
  orders: Order[];
  total: number;
  takenQty: number;
  reload: () => Promise<void>;
  flash: (t: string) => void;
}) {
  const toggle = async (o: Order) => {
    const res = await fetch(`/api/admin/orders/${o.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taken: o.taken ? 0 : 1 }),
    });
    if (!res.ok) return flash("שגיאה");
    await reload();
  };

  const remove = async (o: Order) => {
    if (!confirm(`למחוק את ההזמנה של ${o.name}?`)) return;
    const res = await fetch(`/api/admin/orders/${o.id}`, { method: "DELETE" });
    if (!res.ok) return flash("שגיאה");
    await reload();
    flash("נמחק");
  };

  const sourceLabel: Record<string, string> = { phone: "טלפון", web: "אתר", manual: "ידני" };

  return (
    <div className="card">
      <h2>מכירה בשכונות</h2>
      <div className="stat-grid">
        <Stat label="סה״כ הוזמן" value={fmt(total)} />
        <Stat label="סה״כ נמסר (סומן לקח)" value={fmt(takenQty)} />
        <Stat label="נותר למסור" value={fmt(total - takenQty)} />
      </div>
      <div className="cols">
        {NEIGHBORHOODS.map((nb) => {
          const list = orders.filter((o) => o.neighborhood === nb.key);
          const sum = list.reduce((a, x) => a + x.quantity, 0);
          const sumTaken = list.filter((o) => o.taken).reduce((a, x) => a + x.quantity, 0);
          return (
            <div className="neigh" key={nb.key}>
              <h3>
                <span>{nb.label}</span>
                <span className="total">
                  סה״כ {fmt(sum)} · נמסר {fmt(sumTaken)}
                </span>
              </h3>
              {list.length === 0 && <p className="note">אין הזמנות</p>}
              {list.map((o) => (
                <div className={"order-item" + (o.taken ? " taken" : "")} key={o.id}>
                  <input
                    type="checkbox"
                    checked={!!o.taken}
                    onChange={() => toggle(o)}
                    title="סמן שלקח"
                  />
                  <div className="who">
                    <div>{o.name}</div>
                    <div className="meta">
                      {sourceLabel[o.source] ?? o.source}
                      {o.phone ? ` · ${o.phone}` : ""}
                    </div>
                  </div>
                  <span className="qty">{o.quantity}</span>
                  <button className="btn danger small" onClick={() => remove(o)}>×</button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
