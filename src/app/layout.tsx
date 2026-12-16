import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SessionGuard } from "@/components/SessionGuard";
import { WebLocationReporter } from "@/components/WebLocationReporter";
import { LocationOffBanner } from "@/components/payroll/LocationOffBanner";
import { TenderAnalysisSync } from "@/components/tender/TenderAnalysisSync";
import { GlobalFilePreview } from "@/components/GlobalFilePreview";
import { ChecklistPopupGate } from "@/components/task/ChecklistPopupGate";
import { CelebrationBanner } from "@/components/CelebrationBanner";
import { GreetingPopup } from "@/components/greetings/GreetingPopup";

// Inter — the workhorse UI typeface used across production ERP / SaaS dashboards.
const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Hi-Tech Construction",
  description: "Hi-Tech Construction internal management platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="h-full">
        <SessionGuard />
        <WebLocationReporter />
        <LocationOffBanner />
        <TenderAnalysisSync />
        <CelebrationBanner />
        {children}
        <GlobalFilePreview />
        <ChecklistPopupGate />
        <GreetingPopup />
      </body>
    </html>
  );
}
