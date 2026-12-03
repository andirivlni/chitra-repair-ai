import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { Providers } from "@/components/Providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CHITRA | REPAIR AI — Workshop Repair Productivity",
  description:
    "AI Activity Monitoring Dashboard untuk produktivitas workshop repair dengan integrasi Computer Vision (Afi Vision).",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Read x-nonce on each request so Next.js dynamically attaches the per-request CSP nonce to framework scripts
  await headers();

  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#f4f7fb] text-slate-800 font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
