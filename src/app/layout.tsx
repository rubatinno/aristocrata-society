import type { Metadata, Viewport } from "next";
import { DM_Sans, Geist_Mono, Cormorant_Garamond } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cormorant" });

export const metadata: Metadata = {
  title: { default: "Aristocrata Society", template: "%s · Aristocrata Society" },
  description: "Sistema operacional de evolução individual dos mentorados da Aristocrata University.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0a0909", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${dmSans.variable} ${geistMono.variable} ${cormorant.variable}`}>
      <body className="min-h-dvh">
        {children}
        <Toaster
          theme="dark"
          position="bottom-right"
          toastOptions={{
            style: { background: "#1c1917", border: "1px solid #2a2522", borderRadius: 14, color: "#efe7d8", fontSize: 13 },
          }}
        />
      </body>
    </html>
  );
}
