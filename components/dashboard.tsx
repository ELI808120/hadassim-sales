"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserButton, useClerk } from "@clerk/nextjs";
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
  name_audio_url: string;
  taken: number;
  notes: string;
  created_at: string;
};
type Delivery = { id: number; quantity: number; delivered_at: string; notes: string; created_at: string };
type Tx = { id: number; agent_id: number; kind: string; amount: number; notes: string; created_at: string };
type Admin = { email: string; fixed: boolean; role: "admin" | "operator" };
type Activity = { id: number; at: string; actor: string; action: string; entity: string; entity_id: string; summary: string };
type BackupMeta = { id: number; created_at: string; size: number };
type Data = {
  settings: { grower_total: number; price_per_unit: number; last_ivr_at: string | null };
  agents: Agent[];
  orders: Order[];
  deliveries: Delivery[];
  transactions: Tx[];
  activity: Activity[];
  backups: BackupMeta[];
  admins: Admin[];
  me: string;
  role: "admin" | "operator";
};

type ArchiveData = {
  orders: (Order & { deleted_at: string })[];
  agents: (Agent & { deleted_at: string })[];
  deliveries: (Delivery & { deleted_at: string })[];
  transactions: (Tx & { deleted_at: string; agent_name: string | null })[];
};

/** Display name for an order: typed name, or a fallback for recorded-name/missed-name phone orders. */
function orderTitle(o: { name?: string; name_audio_url?: string }): string {
  const n = (o.name ?? "").trim();
  if (n) return n;
  return o.name_audio_url ? "הקלטת שם" : "מזמין טלפוני";
}

/** Compact play/pause button for a recorded caller name. */
function NameAudio({ url }: { url?: string }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  if (!url) return null;
  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };
  return (
    <span className="name-audio">
      <audio ref={ref} src={url} preload="none" onEnded={() => setPlaying(false)} onPause={() => setPlaying(false)} />
      <button type="button" className="play-btn" onClick={toggle} aria-label={playing ? "עצור השמעת שם" : "השמע הקלטת שם"}>
        <Icon name={playing ? "pause" : "play"} size={13} />
        {playing ? "עצור הקלטה" : "השמע שם"}
      </button>
    </span>
  );
}

/** Smart search: phone digits without punctuation, and every word must match somewhere. */
function matches(q: string, ...fields: (string | undefined)[]): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const digits = needle.replace(/[^0-9]/g, "");
  const hay = fields.map((f) => (f ?? "").toLowerCase()).join(" ");
  const hadDigits = digits.length > 0 && digits === needle.replace(/[\s-]/g, "");
  if (hadDigits) return fields.some((f) => (f ?? "").replace(/[^0-9]/g, "").includes(digits));
  return needle.split(/\s+/).every((tok) => hay.includes(tok) || (tok.replace(/[^0-9]/g, "") !== "" && hay.replace(/[^0-9]/g, "").includes(tok.replace(/[^0-9]/g, ""))));
}

function fmtDateTime(iso: string): string {
  if (!iso) return "";
  const s = iso.replace("T", " ").slice(0, 16);
  const [d, t] = s.split(" ");
  return `${fmtDate(d)} ${t ?? ""}`.trim();
}

type Tab = "summary" | "agents" | "sales" | "manage";
type Filter = "all" | "ramot_alef" | "ramot_gimel" | "sanhedria";
type IconName =
  | "home"
  | "users"
  | "cart"
  | "settings"
  | "box"
  | "wallet"
  | "phone"
  | "clock"
  | "shield"
  | "archive"
  | "save"
  | "activity"
  | "note"
  | "edit"
  | "share"
  | "play"
  | "pause"
  | "bell"
  | "search";

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const p: Record<IconName, React.ReactNode> = {
    home: (
      <>
        <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
      </>
    ),
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    cart: (
      <>
        <circle cx="9" cy="20" r="1.4" />
        <circle cx="18" cy="20" r="1.4" />
        <path d="M2.5 3h2.2l2.3 11.2a1.6 1.6 0 0 0 1.6 1.3h8.7a1.6 1.6 0 0 0 1.6-1.3L20.5 7H6" />
      </>
    ),
    settings: (
      <>
        <path d="M4 6h8" />
        <path d="M18 6h2" />
        <circle cx="15" cy="6" r="2.2" />
        <path d="M4 12h2" />
        <path d="M12 12h8" />
        <circle cx="9" cy="12" r="2.2" />
        <path d="M4 18h8" />
        <path d="M18 18h2" />
        <circle cx="15" cy="18" r="2.2" />
      </>
    ),
    box: (
      <>
        <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
        <path d="m3 8 9 5 9-5" />
        <path d="M12 13v8" />
      </>
    ),
    wallet: (
      <>
        <path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v3" />
        <path d="M3 5v14a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3" />
        <path d="M21 12h-5a2.5 2.5 0 0 0 0 5h5v-5Z" />
      </>
    ),
    phone: (
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" />
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    shield: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    archive: (
      <>
        <rect x="3" y="4" width="18" height="5" rx="2" />
        <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
        <path d="M10 13h4" />
      </>
    ),
    save: (
      <>
        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
        <path d="M7 3v6h8V3" />
        <path d="M7 21v-7h10v7" />
      </>
    ),
    activity: <path d="M3 12h4l2.5-7 5 14 2.5-7h4" />,
    note: (
      <>
        <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" />
        <path d="M14 3v6h6" />
        <path d="M8 13h8M8 17h5" />
      </>
    ),
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </>
    ),
    share: (
      <>
        <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
        <path d="M16 6l-4-4-4 4" />
        <path d="M12 2v13" />
      </>
    ),
    play: <path d="M7 4.5v15l12-7.5Z" fill="currentColor" stroke="none" />,
    pause: (
      <>
        <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
        <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
      </>
    ),
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {p[name]}
    </svg>
  );
}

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

const TABS: { key: Tab; label: string; short: string; icon: IconName }[] = [
  { key: "summary", label: "סקירה", short: "סקירה", icon: "home" },
  { key: "agents", label: "סוכנים ומגדל", short: "סוכנים", icon: "users" },
  { key: "sales", label: "הזמנות ושכונות", short: "הזמנות", icon: "cart" },
  { key: "manage", label: "ניהול מערכת", short: "ניהול", icon: "settings" },
];

const PAGE_INFO: Record<Tab, { eyebrow: string; title: string; desc: string }> = {
  summary: {
    eyebrow: "מבט על",
    title: "סקירה",
    desc: "מצב המכירה במבט אחד: מלאי, חלוקה לסוכנים, גבייה והזמנות בשכונות.",
  },
  agents: {
    eyebrow: "מהמגדל לסוכנים",
    title: "סוכנים ומגדל",
    desc: "מה הגיע מהמגדל, כמה שויך לכל סוכן, מה נאסף ומה שולם.",
  },
  sales: {
    eyebrow: "שטח",
    title: "הזמנות ושכונות",
    desc: "כל ההזמנות לפי שכונה. סמן מי כבר לקח, הוסף הזמנה חדשה או הפעל מצב חלוקה.",
  },
  manage: {
    eyebrow: "תפעול",
    title: "ניהול מערכת",
    desc: "מנהלים והרשאות, גיבויים, ארכיון והיסטוריית פעולות.",
  },
};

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
  const [notify, setNotify] = useState("");
  const [archive, setArchive] = useState<ArchiveData | null>(null);
  const lastOrderId = useRef<number | null>(null);

  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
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
      const next = (await res.json()) as Data;
      setData(next);
      hasData.current = true;

      // Alert when new phone/web orders arrive while the page is open.
      const orders = next.orders;
      const maxId = orders.reduce((m, o) => Math.max(m, o.id), 0);
      if (lastOrderId.current !== null && maxId > lastOrderId.current) {
        const fresh = orders.filter((o) => o.id > (lastOrderId.current ?? 0) && !o.taken);
        if (fresh.length) {
          const o = fresh[0];
          setNotify(
            fresh.length === 1
              ? `הזמנה חדשה: ${orderTitle(o)}${o.phone ? ` (${o.phone})` : ""} · ${fmtNum(o.quantity)} הדסים · ${nbLabel(o.neighborhood)}`
              : `${fresh.length} הזמנות חדשות התקבלו`
          );
          setTimeout(() => setNotify(""), 9000);
        }
      }
      lastOrderId.current = maxId >= (lastOrderId.current ?? 0) ? maxId : lastOrderId.current;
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

  // Remember the last used screen and filters after a refresh.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("hadassim-ui-v1");
      if (!raw) return;
      const ui = JSON.parse(raw) as Record<string, unknown>;
      if (typeof ui.tab === "string") setTab(ui.tab as Tab);
      if (typeof ui.filter === "string") setFilter(ui.filter as Filter);
      if (typeof ui.query === "string") setQuery(ui.query);
      if (typeof ui.orderStatus === "string") setOrderStatus(ui.orderStatus as "all" | "pending" | "taken");
      if (typeof ui.orderSource === "string") setOrderSource(ui.orderSource as "all" | "phone" | "manual");
      if (typeof ui.onlyNotes === "boolean") setOnlyNotes(ui.onlyNotes);
      if (typeof ui.agentQuery === "string") setAgentQuery(ui.agentQuery);
      if (typeof ui.agentStatus === "string") setAgentStatus(ui.agentStatus as "all" | "take" | "debt" | "closed");
      if (typeof ui.agentSort === "string") setAgentSort(ui.agentSort as "due" | "left" | "name");
    } catch {
      // ignore bad stored state
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        "hadassim-ui-v1",
        JSON.stringify({ tab, filter, query, orderStatus, orderSource, onlyNotes, agentQuery, agentStatus, agentSort })
      );
    } catch {
      // ignore storage errors
    }
  }, [tab, filter, query, orderStatus, orderSource, onlyNotes, agentQuery, agentStatus, agentSort]);

  // Booth operators only see the sales screen.
  useEffect(() => {
    if (data && data.role === "operator" && tab !== "sales") setTab("sales");
  }, [data, tab]);

  const openArchive = async () => {
    try {
      const res = await fetch("/api/admin/archive", { cache: "no-store" });
      if (!res.ok) {
        flash("שגיאה בטעינת הארכיון");
        return;
      }
      setArchive((await res.json()) as ArchiveData);
    } catch {
      flash("שגיאת רשת");
    }
  };

  const restoreFromArchive = async (table: string, id: number) => {
    if (await api("/api/admin/archive", "POST", { table, id })) {
      flash("הפריט שוחזר");
      void openArchive();
    }
  };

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
      `למחוק את ההזמנה של "${orderTitle(o)}" (${fmtNum(o.quantity)} הדסים, ${nbLabel(o.neighborhood)})?`,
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
              name_audio_url: o.name_audio_url,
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

  const { signOut } = useClerk();
  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    try {
      await signOut();
    } catch {
      // Clerk may not have a session (password login)
    }
    window.location.href = "/sign-in";
  };

  const visibleTabs = data.role === "operator" ? TABS.filter((t) => t.key === "sales") : TABS;
  const activeTab: Tab = data.role === "operator" ? "sales" : tab;
  const pageInfo = PAGE_INFO[activeTab];

  const agentTx = modal?.kind === "agentEdit"
    ? data.transactions.filter((t) => t.agent_id === modal.agent.id)
    : [];

  return (
    <>
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <span className="brand-logo" aria-hidden="true">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
                <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
              </svg>
            </span>
            <span className="brand-text">
              <b>מכירת הדסים</b>
              <small>ניהול המכירה</small>
            </span>
            {refreshing && <span className="spinner tiny" aria-label="מתעדכן" />}
          </div>

          <label className="topsearch">
            <span className="topsearch-ico" aria-hidden="true">
              <Icon name="search" size={18} />
            </span>
            <input
              type="search"
              placeholder="חפש הזמנה לפי שם, טלפון או הערה"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (activeTab !== "sales") setTab("sales");
              }}
              aria-label="חיפוש בהזמנות"
            />
          </label>

          <div className="top-actions">
            <UserButton />
            <button className="btn ghost small" onClick={() => void logout()} title="יציאה">
              יציאה
            </button>
          </div>
        </header>

        <div className="shell">
          <aside className="sidebar">
            <button
              className="new-btn"
              onClick={() => setModal({ kind: "orderAdd", neighborhood: filter !== "all" ? filter : undefined })}
            >
              <Icon name="edit" size={16} />
              הזמנה חדשה
            </button>

            <div className="side-label">תפריט</div>
            <nav className="side-nav">
              {visibleTabs.map((t) => (
                <button
                  key={t.key}
                  className={"side-link" + (activeTab === t.key ? " active" : "")}
                  onClick={() => setTab(t.key)}
                >
                  <span className="side-ico">
                    <Icon name={t.icon} size={18} />
                  </span>
                  <span className="side-text">{t.label}</span>
                </button>
              ))}
            </nav>

            <div className="side-foot">
              <div className="side-user">
                <span className="side-avatar" aria-hidden="true">
                  {(data.me || adminEmail || "?").slice(0, 1).toUpperCase()}
                </span>
                <span className="side-user-text">
                  <small>מחובר כ־</small>
                  <b dir="ltr">{data.me || adminEmail || "מנהל"}</b>
                </span>
              </div>
            </div>
          </aside>

          <div className="main-col">
            <main className="wrap">
            {msg && <div className="msg ok">{msg}</div>}
            {notify && (
              <div className="msg new-order">
                <span className="msg-ico">
                  <Icon name="bell" size={17} />
                </span>
                <span>{notify}</span>
                <button className="btn small" onClick={() => { setNotify(""); setTab("sales"); }}>להצגה</button>
              </div>
            )}

            <div className="page-head">
              <div className="page-head-text">
                <span className="eyebrow">{pageInfo.eyebrow}</span>
                <h1>{pageInfo.title}</h1>
                <p>{pageInfo.desc}</p>
              </div>
              {activeTab === "sales" && (
                <div className="page-head-actions">
                  <button
                    className="btn"
                    onClick={() => setModal({ kind: "orderAdd", neighborhood: filter !== "all" ? filter : undefined })}
                  >
                    + הזמנה חדשה
                  </button>
                </div>
              )}
            </div>

        {activeTab === "summary" && (
          <>
            <div className="kpis">
              <div className="kpi k1">
                <div className="kpi-top">
                  <div className="k-label">סה״כ מהמגדל</div>
                  <span className="kpi-icon" aria-hidden="true">
                    <Icon name="box" />
                  </span>
                </div>
                <div className="k-value">{fmtNum(growerTotal)}</div>
                <div className="k-sub">נותרו במלאי לחלוקה: {fmtNum(Math.max(0, growerTotal - sumAllocated))}</div>
              </div>
              <div className="kpi k2">
                <div className="kpi-top">
                  <div className="k-label">חלוקה לסוכנים</div>
                  <span className="kpi-icon" aria-hidden="true">
                    <Icon name="users" />
                  </span>
                </div>
                <div className="k-value">
                  <span dir="ltr">
                    {fmtNum(sumTaken)} <small>/ {fmtNum(sumAllocated)}</small>
                  </span>
                </div>
                <div className="k-sub">נלקח בפועל מתוך מה שסוכם</div>
                <div className="bar">
                  <span style={{ width: sumAllocated ? Math.min(100, (sumTaken / sumAllocated) * 100) + "%" : "0%" }} />
                </div>
              </div>
              <div className="kpi k3">
                <div className="kpi-top">
                  <div className="k-label">נגבה מסוכנים</div>
                  <span className="kpi-icon" aria-hidden="true">
                    <Icon name="wallet" />
                  </span>
                </div>
                <div className="k-value">{money(sumPaid)}</div>
                <div className={"k-sub" + (sumDue - sumPaid > 0 ? " bad" : " ok")}>
                  יתרה לגבייה: {money(sumDue - sumPaid)}
                </div>
              </div>
              <div className="kpi k4">
                <div className="kpi-top">
                  <div className="k-label">הזמנות בשכונות</div>
                  <span className="kpi-icon" aria-hidden="true">
                    <Icon name="cart" />
                  </span>
                </div>
                <div className="k-value">{fmtNum(ordersTotal)}</div>
                <div className="k-sub">{fmtNum(ordersTaken)} מתוך {fmtNum(ordersTotal)} הדסים נמסרו</div>
                <div className="bar">
                  <span style={{ width: ordersTotal ? Math.min(100, (ordersTaken / ordersTotal) * 100) + "%" : "0%" }} />
                </div>
              </div>
            </div>

            <div className="section-head">
              <h2>מכירה לפי שכונה</h2>
              <button className="link-btn" onClick={() => setTab("sales")}>
                לכל ההזמנות ←
              </button>
            </div>
            <div className="neigh-cards">
              {NEIGHBORHOODS.map((nb) => {
                const list = data.orders.filter((o) => o.neighborhood === nb.key);
                const total = list.reduce((a, x) => a + x.quantity, 0);
                const taken = list.filter((o) => o.taken).reduce((a, x) => a + x.quantity, 0);
                return (
                  <button className="neigh-card" key={nb.key} onClick={() => openSales(nb.key)}>
                    <div className="n-head">
                      <div className="n-name">{nb.label}</div>
                      <span className="n-go" aria-hidden="true">
                        ←
                      </span>
                    </div>
                    <div className="n-nums">
                      <span>
                        סה״כ<b>{fmtNum(total)}</b>
                      </span>
                      <span>
                        נמסרו<b>{fmtNum(taken)}</b>
                      </span>
                    </div>
                    <div className="bar">
                      <span style={{ width: total ? Math.min(100, (taken / total) * 100) + "%" : "0%" }} />
                    </div>
                  </button>
                );
              })}
            </div>

            <TodayCard orders={data.orders} transactions={data.transactions} price={price} />
          </>
        )}

        {activeTab === "agents" && (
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

        {activeTab === "sales" && (
          <SalesTab
            orders={data.orders}
            filter={filter}
            setFilter={setFilter}
            query={query}
            setQuery={setQuery}
            orderStatus={orderStatus}
            setOrderStatus={setOrderStatus}
            orderSource={orderSource}
            setOrderSource={setOrderSource}
            onlyNotes={onlyNotes}
            setOnlyNotes={setOnlyNotes}
            ivrActive={ivrActive}
            canManage={data.role === "admin"}
            onToggle={async (o) => {
              await api(`/api/admin/orders/${o.id}`, "PATCH", { taken: o.taken ? 0 : 1 });
            }}
            onEdit={(o) => setModal({ kind: "orderEdit", order: o })}
            onDelete={deleteOrder}
            onAdd={() => setModal({ kind: "orderAdd", neighborhood: filter !== "all" ? filter : undefined })}
          />
        )}

        {activeTab === "manage" && (
          <div className="manage-grid">
            <div className="span-2">
              <AdminsCard
                admins={data.admins}
                me={data.me || adminEmail}
                onAdd={async (email, role) => {
                  const ok = await api("/api/admin/admins", "POST", { email, role });
                  if (ok) flash(role === "operator" ? "מפעיל הדוכן נוסף" : "המנהל נוסף");
                  return ok;
                }}
                onSetRole={async (email, role) => {
                  const ok = await api(`/api/admin/admins/${encodeURIComponent(email)}`, "PATCH", { role });
                  if (ok) flash("התפקיד עודכן");
                  return ok;
                }}
                onRemove={deleteAdmin}
                onSetPassword={async (email, password) => {
                  const ok = await api(`/api/admin/admins/${encodeURIComponent(email)}/password`, "POST", { password });
                  if (ok) flash(`הסיסמה נקבעה עבור ${email}`);
                  return ok;
                }}
              />
            </div>
            <BackupsCard
              backups={data.backups}
              onBackup={async () => {
                if (await api("/api/admin/backup", "POST")) flash("גיבוי נוצר");
              }}
            />
            <div className="card">
              <div className="card-head">
                <div className="card-title-block">
                  <h2>ארכיון</h2>
                  <p className="card-desc">פריטים שנמחקו נשמרים כאן. אפשר להחזיר אותם בכל עת.</p>
                </div>
                <button className="btn ghost small" onClick={() => void openArchive()}>
                  פתיחת הארכיון
                </button>
              </div>
            </div>
            <div className="span-2">
              <ActivityCard activity={data.activity} />
            </div>
            <div className="span-2">
              <PhoneHelp />
            </div>
          </div>
        )}
            </main>
          </div>
        </div>
      </div>

      <nav className="bottom-nav">
        {visibleTabs.map((t) => (
          <button key={t.key} className={activeTab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
            <span className="ico">
              <Icon name={t.icon} size={20} />
            </span>
            <span>{t.short}</span>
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
        <Modal title={`עריכת הזמנה — ${orderTitle(modal.order)}`} onClose={() => setModal(null)}>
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

      {archive && (
        <Modal title="ארכיון" onClose={() => setArchive(null)}>
          <div className="archive-box">
            {archive.orders.length + archive.agents.length + archive.deliveries.length + archive.transactions.length === 0 ? (
              <div className="empty">הארכיון ריק</div>
            ) : (
              <>
                {archive.orders.map((o) => (
                  <div className="arc-row" key={`o${o.id}`}>
                    <span className="pill">הזמנה</span>
                    <span className="arc-main">
                      {orderTitle(o)} · {fmtNum(o.quantity)} · {nbLabel(o.neighborhood)}
                      {o.notes ? ` · 📝 ${o.notes}` : ""}
                    </span>
                    <button className="btn ghost small" onClick={() => void restoreFromArchive("orders", o.id)}>
                      שחזר
                    </button>
                  </div>
                ))}
                {archive.agents.map((a) => (
                  <div className="arc-row" key={`a${a.id}`}>
                    <span className="pill">סוכן</span>
                    <span className="arc-main">
                      {a.name} · הוזמן {fmtNum(a.allocated)}
                    </span>
                    <button className="btn ghost small" onClick={() => void restoreFromArchive("agents", a.id)}>
                      שחזר
                    </button>
                  </div>
                ))}
                {archive.deliveries.map((d) => (
                  <div className="arc-row" key={`d${d.id}`}>
                    <span className="pill">משלוח</span>
                    <span className="arc-main">
                      {fmtNum(d.quantity)} · {fmtDate(d.delivered_at)}
                      {d.notes ? ` · 📝 ${d.notes}` : ""}
                    </span>
                    <button className="btn ghost small" onClick={() => void restoreFromArchive("deliveries", d.id)}>
                      שחזר
                    </button>
                  </div>
                ))}
                {archive.transactions.map((t) => (
                  <div className="arc-row" key={`t${t.id}`}>
                    <span className="pill">תנועה</span>
                    <span className="arc-main">
                      {t.agent_name ?? "—"} · {t.kind === "pickup" ? "איסוף" : "תשלום"} · {fmtNum(t.amount)}
                    </span>
                    <button className="btn ghost small" onClick={() => void restoreFromArchive("transactions", t.id)}>
                      שחזר
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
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
  onSetRole,
  onRemove,
  onSetPassword,
}: {
  admins: Admin[];
  me: string;
  onAdd: (email: string, role: "admin" | "operator") => Promise<boolean>;
  onSetRole: (email: string, role: "admin" | "operator") => Promise<boolean>;
  onRemove: (email: string) => void;
  onSetPassword: (email: string, password: string) => Promise<boolean>;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "operator">("admin");
  const [busy, setBusy] = useState(false);
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pwValue, setPwValue] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const savePassword = async (target: string) => {
    if (pwValue.length < 6) return;
    setPwBusy(true);
    const ok = await onSetPassword(target, pwValue);
    setPwBusy(false);
    if (ok) {
      setPwFor(null);
      setPwValue("");
    }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    const ok = await onAdd(email.trim(), role);
    if (ok) setEmail("");
    setBusy(false);
  };
  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title-block">
          <h2>מנהלים ומפעילים</h2>
          <p className="card-desc">רק מי שמופיע ברשימה יכול להיכנס לאתר. אפשר לקבוע סיסמה אישית לכל משתמש.</p>
        </div>
      </div>
      <div className="admin-list">
        {admins.map((a) => (
          <div className="admin-row" key={a.email}>
            <span dir="ltr">{a.email}</span>
            {a.email === me && <span className="pill ok">אתה</span>}
            <span className={"pill" + (a.role === "operator" ? " warn" : "")}>
              {a.role === "operator" ? "מפעיל דוכן" : "מנהל"}
            </span>
            <button
              className="btn ghost small"
              onClick={() => {
                setPwFor(pwFor === a.email ? null : a.email);
                setPwValue("");
              }}
            >
              סיסמה
            </button>
            {a.fixed ? (
              <span className="muted" style={{ fontSize: 12 }}>מוגדר במערכת</span>
            ) : (
              <>
                <button
                  className="btn ghost small"
                  onClick={() => void onSetRole(a.email, a.role === "admin" ? "operator" : "admin")}
                >
                  {a.role === "admin" ? "הפוך למפעיל" : "הפוך למנהל"}
                </button>
                <button className="btn danger small" onClick={() => onRemove(a.email)}>
                  הסר
                </button>
              </>
            )}
            {pwFor === a.email && (
              <div className="row" style={{ width: "100%", marginTop: 6 }}>
                <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 160 }}>
                  <label>סיסמה חדשה (לפחות 6 תווים)</label>
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="new-password"
                    value={pwValue}
                    onChange={(e) => setPwValue(e.target.value)}
                  />
                </div>
                <button
                  className="btn small"
                  disabled={pwBusy || pwValue.length < 6}
                  onClick={() => void savePassword(a.email)}
                >
                  שמור סיסמה
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <form className="row" onSubmit={submit} style={{ marginTop: 12 }}>
        <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 200 }}>
          <label>הוספת משתמש לפי כתובת מייל</label>
          <input
            type="email"
            dir="ltr"
            placeholder="name@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field" style={{ marginBottom: 0, minWidth: 140 }}>
          <label>תפקיד</label>
          <select value={role} onChange={(e) => setRole(e.target.value as "admin" | "operator")}>
            <option value="admin">מנהל</option>
            <option value="operator">מפעיל דוכן</option>
          </select>
        </div>
        <button className="btn" type="submit" disabled={busy}>
          הוסף
        </button>
      </form>
      <p className="muted" style={{ marginBottom: 0, marginTop: 8 }}>
        “מפעיל דוכן” רואה רק את מסך המכירה בשכונות, מסמן “נמסר” ומוסיף הזמנות, ואינו יכול למחוק או לשנות סוכנים ומגדל. כל משתמש יכול להתחבר עם חשבון Google של אותו מייל, או עם סיסמה שתיקבע כאן על ידי לחיצה על “סיסמה”.
      </p>
    </div>
  );
}

function TodayCard({ orders, transactions, price }: { orders: Order[]; transactions: Tx[]; price: number }) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const takenToday = orders.filter((o) => o.taken && String(o.created_at).slice(0, 10) === todayStr);
  const takenQty = takenToday.reduce((a, o) => a + o.quantity, 0);
  const paymentsToday = transactions
    .filter((t) => t.kind === "payment" && String(t.created_at).slice(0, 10) === todayStr)
    .reduce((a, t) => a + t.amount, 0);
  const newOrdersToday = orders.filter((o) => String(o.created_at).slice(0, 10) === todayStr);
  return (
    <div className="card today-card">
      <div className="card-head">
        <div className="card-title-block">
          <h2>היום · {fmtDate(todayStr)}</h2>
          <p className="card-desc">מה קרה היום: הזמנות חדשות, מסירות ותשלומים.</p>
        </div>
      </div>
      <div className="today-grid">
        <div>
          <span className="lbl">הזמנות חדשות היום</span>
          <b>{fmtNum(newOrdersToday.length)}</b>
        </div>
        <div>
          <span className="lbl">נמסר היום (הדסים)</span>
          <b>{fmtNum(takenQty)}</b>
        </div>
        <div>
          <span className="lbl">שווי שנמסר היום</span>
          <b>{money(takenQty * price)}</b>
        </div>
        <div>
          <span className="lbl">התקבל מסוכנים היום</span>
          <b>{money(paymentsToday)}</b>
        </div>
      </div>
    </div>
  );
}

function BackupsCard({ backups, onBackup }: { backups: BackupMeta[]; onBackup: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title-block">
          <h2>גיבויים</h2>
          <p className="card-desc">גיבוי אוטומטי פעם ביום ואפשר לגבות ידנית. נשמרים 30 הגיבויים האחרונים.</p>
        </div>
        <button
          className="btn ghost small"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onBackup();
            setBusy(false);
          }}
        >
          גבה עכשיו
        </button>
      </div>
      {backups.length === 0 ? (
        <div className="muted">אין גיבויים עדיין</div>
      ) : (
        <div className="backup-list">
          {backups.map((b) => (
            <div className="backup-row" key={b.id}>
              <span>{fmtDateTime(b.created_at)}</span>
              <span className="muted">{Math.round(b.size / 1024)} KB</span>
              <a className="btn ghost small" href={`/api/admin/backup?id=${b.id}`} download>
                הורד
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ActivityCard({ activity }: { activity: Activity[] }) {
  const entityLabel: Record<string, string> = {
    agent: "סוכן",
    order: "הזמנה",
    delivery: "משלוח",
    transaction: "תנועה",
    admin: "משתמש",
    settings: "הגדרות",
  };
  const actionLabel: Record<string, string> = {
    create: "נוסף",
    update: "עודכן",
    delete: "נמחק",
    restore: "שוחזר",
  };
  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title-block">
          <h2>היסטוריית פעולות</h2>
          <p className="card-desc">מי שינה מה ומתי. הפעולות האחרונות מופיעות ראשונות.</p>
        </div>
      </div>
      {activity.length === 0 ? (
        <div className="muted">אין פעולות עדיין</div>
      ) : (
        <div className="activity-list">
          {activity.map((a) => (
            <div className="activity-row" key={a.id}>
              <span className="pill">{actionLabel[a.action] ?? a.action}</span>
              <span className="act-main">
                <b>{entityLabel[a.entity] ?? a.entity}</b> · {a.summary}
              </span>
              <span className="muted act-meta">
                {a.actor || "מערכת"} · {fmtDateTime(a.at)}
              </span>
            </div>
          ))}
        </div>
      )}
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
      if (q && !matches(q, a.name, a.phone, a.notes)) return false;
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
  const allAllocated = data.agents.reduce((a, x) => a + x.allocated, 0);
  const allDue = data.agents.reduce((a, x) => a + x.allocated * price, 0);
  const allPaid = data.agents.reduce((a, x) => a + x.paid, 0);

  return (
    <>
      <div className="stat-strip">
        <div className="stat">
          <span className="lbl">סה״כ מהמגדל</span>
          <b>{fmtNum(growerTotal)}</b>
        </div>
        <div className="stat">
          <span className="lbl">שויך לסוכנים</span>
          <b>{fmtNum(allAllocated)}</b>
        </div>
        <div className="stat">
          <span className="lbl">נותר במלאי</span>
          <b>{fmtNum(Math.max(0, growerTotal - allAllocated))}</b>
        </div>
        <div className={"stat" + (allDue - allPaid > 0 ? " bad" : " ok")}>
          <span className="lbl">יתרה לגבייה מסוכנים</span>
          <b>{money(allDue - allPaid)}</b>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-title-block">
            <h2>משלוחים מהמגדל</h2>
            <p className="card-desc">
              כל משלוח מוסיף הדסים למלאי. משלוח אחרון: {lastDelivery ? fmtDate(lastDelivery) : "—"}
            </p>
          </div>
          <button className="btn ghost small" onClick={onAddDelivery}>
            + הוספת משלוח
          </button>
        </div>
        <div className="toolbar-row" style={{ marginBottom: 12 }}>
          <label className="price-field">
            מחיר ליחידה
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
            />
            <b>₪</b>
          </label>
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
                  {d.notes ? short(d.notes, 40) : ""}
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
          <div className="card-title-block">
            <h2>סוכנים</h2>
            <p className="card-desc">כמה שויך לכל סוכן, מה נאסף ומה שולם. “איסוף” ו“תשלום” מעדכנים את היתרות.</p>
          </div>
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
          <a className="btn ghost small" href="/api/admin/export?type=agents" download>
            ייצוא לאקסל
          </a>
          <button className="btn ghost small" onClick={() => window.print()}>
            הדפסה
          </button>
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
                  {a.notes && <div className="ac-notes">{a.notes}</div>}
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
  orderStatus,
  setOrderStatus,
  orderSource,
  setOrderSource,
  onlyNotes,
  setOnlyNotes,
  ivrActive,
  canManage,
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
  orderStatus: "all" | "pending" | "taken";
  setOrderStatus: (s: "all" | "pending" | "taken") => void;
  orderSource: "all" | "phone" | "manual";
  setOrderSource: (s: "all" | "phone" | "manual") => void;
  onlyNotes: boolean;
  setOnlyNotes: (v: boolean) => void;
  ivrActive: boolean;
  canManage: boolean;
  onToggle: (o: Order) => Promise<void>;
  onEdit: (o: Order) => void;
  onDelete: (o: Order) => void;
  onAdd: () => void;
}) {
  const sourceLabel: Record<string, string> = { phone: "טלפון", web: "אתר", manual: "ידני" };
  const [dispatchMode, setDispatchMode] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const shareOrder = async (o: Order) => {
    const text = `שלום ${orderTitle(o)}, ההזמנה שלך להדסים: ${o.quantity} יחידות, ${nbLabel(o.neighborhood)} 🎉`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: "מכירת הדסים", text });
        return;
      }
      await navigator.clipboard.writeText(o.phone ? `${text} (${o.phone})` : text);
      setCopiedId(o.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // user cancelled share
    }
  };

  const list = useMemo(() => {
    return orders.filter((o) => {
      if (filter !== "all" && o.neighborhood !== filter) return false;
      if (dispatchMode && o.taken) return false;
      if (orderStatus === "pending" && o.taken) return false;
      if (orderStatus === "taken" && !o.taken) return false;
      if (orderSource !== "all") {
        if (orderSource === "phone" && o.source !== "phone") return false;
        if (orderSource === "manual" && o.source === "phone") return false;
      }
      if (onlyNotes && !o.notes) return false;
      if (query.trim() && !matches(query, o.name, o.phone, o.notes)) return false;
      return true;
    });
  }, [orders, filter, query, orderStatus, orderSource, onlyNotes, dispatchMode]);

  const totalQty = list.reduce((a, x) => a + x.quantity, 0);
  const pendingQty = list.filter((o) => !o.taken).reduce((a, x) => a + x.quantity, 0);
  const nbName = filter === "all" ? "כל השכונות" : nbLabel(filter);

  return (
    <>
      <div className="card filter-card">
        <div className="toolbar">
          <div className="toolbar-row">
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
              list="order-suggestions"
              placeholder="חפש שם, טלפון או הערה"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <datalist id="order-suggestions">
              {orders.map((o) => (
                <option key={o.id} value={o.name} />
              ))}
            </datalist>
          </div>
          <div className="toolbar-row">
            <div className="segmented status-seg">
              {(
                [
                  ["all", "הכל"],
                  ["pending", "טרם נאסף"],
                  ["taken", "נאסף"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} className={orderStatus === k ? "active" : ""} onClick={() => setOrderStatus(k)}>
                  {label}
                </button>
              ))}
            </div>
            <button
              className={"toggle-btn" + (dispatchMode ? " on" : "")}
              onClick={() => setDispatchMode(!dispatchMode)}
            >
              {dispatchMode ? "מצב חלוקה פעיל ✓" : "מצב חלוקה"}
            </button>
            <details className="more-filters">
              <summary>
                עוד סינון{(orderSource !== "all" ? 1 : 0) + (onlyNotes ? 1 : 0) > 0 ? ` · ${(orderSource !== "all" ? 1 : 0) + (onlyNotes ? 1 : 0)}` : ""}
              </summary>
              <div className="more-filters-body">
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
                  רק הזמנות עם הערות
                </button>
                {canManage && (
                  <>
                    <a className="btn ghost small" href="/api/admin/export?type=orders" download>
                      ייצוא לאקסל
                    </a>
                    <button className="btn ghost small" onClick={() => window.print()}>
                      הדפסה
                    </button>
                  </>
                )}
              </div>
            </details>
            <a
              className="phone-status"
              href="tel:+972772292731"
              style={{ marginInlineStart: "auto", textDecoration: "none" }}
              title="הזמנה בטלפון: הקש 1 לרמות א׳, 2 לרמות ג׳, 3 לסנהדריה, ואז כמות"
            >
              <span className={"dot" + (ivrActive ? " on" : "")} />
              קליטה טלפונית: {ivrActive ? "פעיל" : "ממתין"} · {PHONE_NUMBER}
            </a>
          </div>
        </div>
      </div>

      <div className="card">
        {list.length === 0 ? (
          <div className="empty">
            <div>{dispatchMode ? "אין מי שנותר לחלק" : "אין הזמנות להצגה"}</div>
            {!dispatchMode && (
              <button className="btn small" style={{ marginTop: 12 }} onClick={onAdd}>
                + הוספת הזמנה
              </button>
            )}
          </div>
        ) : dispatchMode ? (
          <div className="dispatch-list">
            {list.map((o) => (
              <div className="dispatch-card" key={o.id}>
                <div className="dc-info">
                  <div className="dc-name">{orderTitle(o)}</div>
                  <div className="dc-sub">
                    {nbLabel(o.neighborhood)} · {sourceLabel[o.source] ?? o.source}
                  </div>
                  {o.phone && (
                    <a className="dc-phone" href={`tel:${o.phone}`}>
                      <Icon name="phone" size={13} /> {o.phone}
                    </a>
                  )}
                  <br />
                  <NameAudio url={o.name_audio_url} />
                  {o.notes && (
                    <div className="dc-note">
                      <Icon name="note" size={13} /> {o.notes}
                    </div>
                  )}
                </div>
                <div className="dc-qty">
                  <span>{fmtNum(o.quantity)}</span>
                  <small>הדסים</small>
                </div>
                <div className="dc-actions">
                  <button className="btn taken-btn" onClick={() => onToggle(o)}>
                    נמסר ✓
                  </button>
                  <button className="btn ghost small" onClick={() => void shareOrder(o)}>
                    {copiedId === o.id ? "הועתק" : "שלח SMS"}
                  </button>
                </div>
              </div>
            ))}
          </div>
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
                          aria-label={`סמן ${orderTitle(o)} כנמסר`}
                        />
                      </td>
                      <td style={{ fontWeight: 600, textDecoration: o.taken ? "line-through" : undefined, color: o.taken ? "var(--muted)" : undefined }}>
                        <span className="order-name">{orderTitle(o)}</span>
                        <NameAudio url={o.name_audio_url} />
                      </td>
                      <td className="num">
                        {o.phone ? (
                          <a className="order-phone" href={`tel:${o.phone}`} dir="ltr">
                            <Icon name="phone" size={13} /> {o.phone}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <span className="badge-n">{nbLabel(o.neighborhood)}</span>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>{fmtNum(o.quantity)}</td>
                      <td>
                        <span className="source-ico" title={sourceLabel[o.source] ?? o.source}>
                          <Icon name={o.source === "phone" ? "phone" : "edit"} size={14} />
                        </span>
                      </td>
                      <td className="note-cell">
                        {o.notes ? (
                          <button className="note-tag" title={o.notes} onClick={() => onEdit(o)}>
                            <Icon name="note" size={12} /> {short(o.notes, 18)}
                          </button>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <button className="btn ghost small" onClick={() => void shareOrder(o)}>
                          {copiedId === o.id ? "הועתק" : "שתף"}
                        </button>{" "}
                        {canManage && (
                          <>
                            <button className="btn ghost small" onClick={() => onEdit(o)}>
                              ערוך
                            </button>{" "}
                            <button className="btn danger small" onClick={() => onDelete(o)}>
                              מחק
                            </button>
                          </>
                        )}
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
                    aria-label={`סמן ${orderTitle(o)} כנמסר`}
                  />
                  <div className="who" onClick={() => onEdit(o)}>
                    <div className="nm">{orderTitle(o)}</div>
                    <div className="ph">
                      {o.phone ? (
                        <a className="order-phone" href={`tel:${o.phone}`} dir="ltr" onClick={(e) => e.stopPropagation()}>
                          <Icon name="phone" size={13} /> {o.phone}
                        </a>
                      ) : (
                        "—"
                      )}{" "}
                      · {nbLabel(o.neighborhood)} · {sourceLabel[o.source] ?? o.source}
                    </div>
                    <NameAudio url={o.name_audio_url} />
                    {o.notes && (
                      <div className="ph">
                        <Icon name="note" size={12} /> {o.notes}
                      </div>
                    )}
                  </div>
                  <span className="qty">{fmtNum(o.quantity)}</span>
                  <button className="btn ghost small" onClick={() => void shareOrder(o)} title="שלח הודעת SMS" aria-label="שלח הודעת SMS">
                    {copiedId === o.id ? "✓" : <Icon name="share" size={14} />}
                  </button>
                  {canManage && (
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
                  )}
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
          <span className="lbl">הזמנות</span>
          <span className="val">{fmtNum(list.length)}</span>
        </div>
        <div className="sb-item">
          <span className="lbl">הדסים</span>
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
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className={"overlay" + (top ? " top" : "")} onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="modal-x" onClick={onClose} aria-label="סגור">
            ×
          </button>
        </div>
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
  const hasAudio = !!initial?.name_audio_url;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() && !hasAudio) return;
    setBusy(true);
    await onSubmit(name.trim(), phone.trim(), neighborhood, Number(quantity) || 1, notes.trim());
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      {hasAudio && (
        <div className="field">
          <label>הקלטת שם המתקשר</label>
          <NameAudio url={initial?.name_audio_url} />
        </div>
      )}
      <div className="field">
        <label>{hasAudio ? "שם המזמין (לא חובה)" : "שם המזמין"}</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus required={!hasAudio} />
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
        <div className="qty-chips">
          {[1, 2, 3, 5, 10].map((n) => (
            <button
              type="button"
              key={n}
              className={String(n) === quantity ? "active" : ""}
              onClick={() => setQuantity(String(n))}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>הערות (להשאיר אצל השכן, לבקש ברור…)</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      </div>
      <div className="modal-actions">
        <button className="btn" type="submit" disabled={busy}>
          שמור הזמנה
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
