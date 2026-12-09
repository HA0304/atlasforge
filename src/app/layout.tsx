import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AtlasForge — Developer Studio & World Sandbox",
  description: "Validate and edit geographic datasets, or generate fictional worlds, with a shared vector workspace.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
