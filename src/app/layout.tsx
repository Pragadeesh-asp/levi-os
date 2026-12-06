import type { Metadata, Viewport } from "next";
import { Bangers } from "next/font/google";
import { InstallSetup } from "@/components/Install";
import "./globals.css";

export const metadata: Metadata = {
  title: "LEVI Leveling",
  description: "Evidence-based personal operating system",
  applicationName: "LEVI Leveling",
  appleWebApp: { capable: true, title: "Leveling", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  // A private app: nothing here belongs in a search engine.
  robots: { index: false, follow: false },
};

/** Comic lettering for sound effects only ("LEVEL UP!", "DON!"); never for reading text. */
const sfx = Bangers({ weight: "400", subsets: ["latin"], variable: "--font-sfx", display: "swap" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Draw behind the notch and home bar; globals.css keeps content clear of them.
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={sfx.variable}>
      <body>
        {children}
        <InstallSetup />
      </body>
    </html>
  );
}
