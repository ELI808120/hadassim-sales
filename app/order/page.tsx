"use client";

import { useState } from "react";
import { NEIGHBORHOODS } from "@/lib/neighborhoods";
import PhoneHelp from "@/components/phone-help";

export default function OrderPage() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [neighborhood, setNeighborhood] = useState<string>("ramot_alef");
  const [quantity, setQuantity] = useState("1");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, phone, neighborhood, quantity: Number(quantity), notes }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setStatus({ ok: false, text: body.error ?? "שגיאה" });
      } else {
        setStatus({ ok: true, text: `תודה ${name}! ההזמנה נרשמה: ${quantity} הדסים, ${NEIGHBORHOODS.find((n) => n.key === neighborhood)?.label}` });
        setName("");
        setPhone("");
        setQuantity("1");
        setNotes("");
      }
    } catch {
      setStatus({ ok: false, text: "שגיאת רשת" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <div className="auth-brand">
        <div className="auth-logo">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
            <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
          </svg>
        </div>
        <h1 className="auth-title">הזמנת הדסים</h1>
        <p className="auth-sub">מלאו את הפרטים וההזמנה תירשם מיד.</p>
      </div>
      <form className="card form-narrow" onSubmit={submit}>
        {status && <div className={"msg " + (status.ok ? "ok" : "err")}>{status.text}</div>}
        <div className="field" style={{ marginBottom: 10 }}>
          <label>שם</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>טלפון (לא חובה)</label>
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>שכונה</label>
          <select value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)}>
            {NEIGHBORHOODS.map((n) => (
              <option key={n.key} value={n.key}>
                {n.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ marginBottom: 14 }}>
          <label>כמות</label>
          <input
            type="number"
            min={1}
            max={500}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </div>
        <div className="field" style={{ marginBottom: 14 }}>
          <label>הערות (לא חובה)</label>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} />
        </div>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "שולח…" : "הזמן"}
        </button>
      </form>
      <div className="form-narrow">
        <PhoneHelp />
      </div>
    </div>
  );
}
