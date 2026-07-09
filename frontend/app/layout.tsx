import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Job Application Copilot",
  description: "Review and manage AI job matches.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/app.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
