import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgriSpray AI — Pesticide Compliance in 30 Seconds",
  description: "Photo the label, tap the field, done. EU spray record compliance made simple.",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}