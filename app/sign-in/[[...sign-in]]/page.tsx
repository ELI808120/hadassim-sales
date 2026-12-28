import { SignIn } from "@clerk/nextjs";
import PasswordLogin from "@/components/password-login";

export default function SignInPage() {
  return (
    <div className="center">
      <div className="auth-brand">
        <div className="auth-logo">🌿</div>
        <h1 className="auth-title">מכירת הדסים</h1>
        <p className="auth-sub">כניסה לניהול המכירה</p>
      </div>
      <PasswordLogin />
      <div className="auth-divider form-narrow">
        <span />
        או התחברות עם גוגל
        <span />
      </div>
      <SignIn routing="hash" />
    </div>
  );
}
