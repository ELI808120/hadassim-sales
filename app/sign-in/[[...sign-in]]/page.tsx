import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="center">
      <h1 style={{ margin: 0 }}>מכירת הדסים</h1>
      <SignIn routing="hash" />
    </div>
  );
}
