import type { Metadata } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import "./globals.css";
import { Providers } from "@/components/Providers";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
});

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "RAYIP — Workshop Repair Productivity",
  description:
    "RAYIP — AI Activity Monitoring Dashboard untuk produktivitas workshop repair dengan integrasi Computer Vision (Afi Vision).",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Read x-nonce on each request so Next.js dynamically attaches the per-request CSP nonce to framework scripts
  await headers();

  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#fafafa] text-[#171717] font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
