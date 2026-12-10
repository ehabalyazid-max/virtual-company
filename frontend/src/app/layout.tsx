import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/stores/theme-provider";

export const metadata: Metadata = {
  title: "VIRTUAL COMPANY — 3D AI Corporate Simulation",
  description: "A realistic 3D company building with 15 specialized AI agent employees.",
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
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
