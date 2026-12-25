import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { heIL } from "@clerk/localizations";
import "./globals.css";

export const metadata: Metadata = {
  title: "מכירת הדסים",
  description: "ניהול מכירת הדסים: מגדל, סוכנים והזמנות",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider localization={heIL}>
      <html lang="he" dir="rtl">
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
