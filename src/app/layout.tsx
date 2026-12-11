import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { NavBar } from "@/components/NavBar";

export const metadata: Metadata = {
  title: "Gambit — Play & Review Chess",
  description:
    "Play chess locally, against Stockfish or online with friends. Get a full Stockfish-powered game review with an evaluation bar, move classifications and accuracy.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#161512",
};

const themeScript = `try{var s=JSON.parse(localStorage.getItem('gambit.settings.v2')||localStorage.getItem('gambit.settings.v1')||'null');var t=s&&s.theme||(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <Providers>
          <NavBar />
          <main className="site-main mx-auto w-full max-w-7xl px-3 pb-16 pt-4 sm:px-5">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
