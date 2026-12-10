import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/stores/theme-provider";

export const metadata: Metadata = {
  title: "VIRTUAL COMPANY — محاكاة الشركة الذكية ثلاثية الأبعاد",
  description: "شركة افتراضية كاملة بموظفين ذكاء اصطناعي ومبنى ثلاثي الأبعاد — لوحة تحكم المالك.",
};

const themeInit = `
try {
  const t = localStorage.getItem("vc-theme");
  if (t === "dark" || (!t && matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.classList.add("dark");
  }
} catch (e) {}
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
