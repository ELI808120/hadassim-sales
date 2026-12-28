import { SignIn } from "@clerk/nextjs";
import PasswordLogin from "@/components/password-login";

export default function SignInPage() {
  return (
    <div className="center">
      <h1 style={{ margin: 0 }}>מכירת הדסים</h1>
      <PasswordLogin />
      <div className="form-narrow" style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--muted)", fontSize: 13 }}>
        <span style={{ flex: 1, height: 1, background: "var(--border, #e5e7eb)" }} />
        או התחברות עם גוגל
        <span style={{ flex: 1, height: 1, background: "var(--border, #e5e7eb)" }} />
      </div>
      <SignIn routing="hash" />
    </div>
  );
}
