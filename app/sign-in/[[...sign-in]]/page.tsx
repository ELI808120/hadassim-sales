import { SignIn } from "@clerk/nextjs";
import PasswordLogin from "@/components/password-login";

const clerkAppearance = {
  variables: {
    colorPrimary: "#7ad3a4",
    colorBackground: "#303e37",
    colorText: "#f3f7f4",
    colorTextSecondary: "#a9b9b0",
    colorInputBackground: "#28342e",
    colorInputText: "#f3f7f4",
    colorNeutral: "#f3f7f4",
    colorDanger: "#ffb9b9",
    borderRadius: "12px",
    fontFamily: "var(--font-heebo), Arial, sans-serif",
  },
};

export default function SignInPage() {
  return (
    <div className="center">
      <div className="auth-brand">
        <div className="auth-logo">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#0d2a1b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
            <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
          </svg>
        </div>
        <h1 className="auth-title">מכירת הדסים</h1>
        <p className="auth-sub">כניסה לניהול המכירה</p>
      </div>
      <PasswordLogin />
      <div className="auth-divider form-narrow">
        <span />
        או התחברות עם גוגל
        <span />
      </div>
      <SignIn routing="hash" appearance={clerkAppearance} />
    </div>
  );
}
