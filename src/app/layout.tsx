import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Field Intelligence",
  description: "Voice-first commercial intelligence for field sales teams.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
