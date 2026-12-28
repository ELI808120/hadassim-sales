"use client";

import { useState } from "react";

export default function PasswordLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErr(body.error ?? "שגיאה בהתחברות");
        setBusy(false);
        return;
      }
      window.location.href = "/";
    } catch {
      setErr("שגיאת רשת");
      setBusy(false);
    }
  };

  return (
    <form className="card form-narrow" onSubmit={submit} style={{ marginBottom: 0 }}>
      <h2 style={{ margin: "0 0 12px" }}>כניסה עם מייל וסיסמה</h2>
      {err && <div className="msg err">{err}</div>}
      <div className="field">
        <label htmlFor="login-email">מייל</label>
        <input
          id="login-email"
          type="email"
          dir="ltr"
          autoComplete="email"
          placeholder="name@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="login-password">סיסמה</label>
        <input
          id="login-password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>
      <button className="btn" type="submit" disabled={busy} style={{ width: "100%" }}>
        {busy ? "מתחבר..." : "התחבר"}
      </button>
    </form>
  );
}
