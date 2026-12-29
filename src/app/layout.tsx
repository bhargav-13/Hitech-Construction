import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SessionGuard } from "@/components/SessionGuard";
import { PrivateBooksGuard } from "@/components/PrivateBooksGuard";
import { PRIVATE_BOOKS_KEY } from "@/lib/api";
import { WebLocationReporter } from "@/components/WebLocationReporter";
import { LocationOffBanner } from "@/components/payroll/LocationOffBanner";
import { TenderAnalysisSync } from "@/components/tender/TenderAnalysisSync";
import { GlobalFilePreview } from "@/components/GlobalFilePreview";
import { ChecklistPopupGate } from "@/components/task/ChecklistPopupGate";
import { CelebrationBanner } from "@/components/CelebrationBanner";
import { NotificationToasts } from "@/components/task/NotificationToasts";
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

/**
 * Private books (see lib/api.ts): when this tab holds a private-books key, two things have to be
 * true before a single line of the app runs.
 *
 *  1. The screen is already black — no flash of the normal theme.
 *  2. Nothing the app caches in the browser crosses between the two sets of books. Form drafts,
 *     item masters, saved filters and the persisted stores all go through `localStorage`; while the
 *     private books are open that name is pointed at this tab's sessionStorage under a "pb:" prefix
 *     instead. So the private books never read the normal books' cached rows, and never leave a
 *     draft of a confidential bill behind in localStorage for the next person on this computer.
 *     Only the sign-in itself (tokens, user, company, network fallback) still reads the real store.
 *
 * Kept as plain ES5 in a string: it is not part of any bundle.
 */
const PRIVATE_BOOKS_BOOT = `(function(){try{
var ss=window.sessionStorage;if(!ss.getItem(${JSON.stringify(PRIVATE_BOOKS_KEY)}))return;
document.documentElement.classList.add("pb");
var real=window.localStorage,P="pb:";
var keep=/^(hitech_access_token|hitech_refresh_token|hitech_session_user|hitech_uid|hitech\\.companyId\\.v1|hitech\\.apiViaProxy\\.v1)$/;
var shim={
getItem:function(k){k=String(k);return keep.test(k)?real.getItem(k):ss.getItem(P+k)},
setItem:function(k,v){k=String(k);if(keep.test(k))real.setItem(k,v);else ss.setItem(P+k,String(v))},
removeItem:function(k){k=String(k);if(keep.test(k))real.removeItem(k);else ss.removeItem(P+k)},
clear:function(){},key:function(){return null},length:0};
Object.defineProperty(window,"localStorage",{configurable:true,get:function(){return shim}});
}catch(e){}})();`;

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
      // The script below adds a class to this element before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* Runs while the HTML is parsed, before any bundle and before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: PRIVATE_BOOKS_BOOT }} />
      </head>
      <body className="h-full">
        <PrivateBooksGuard />
        <SessionGuard />
        <WebLocationReporter />
        <LocationOffBanner />
        <TenderAnalysisSync />
        <CelebrationBanner />
        {children}
        <GlobalFilePreview />
        <ChecklistPopupGate />
        <GreetingPopup />
        <NotificationToasts />
      </body>
    </html>
  );
}
