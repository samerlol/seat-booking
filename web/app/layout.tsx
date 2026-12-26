import type { ReactNode } from 'react';
import './style.css';

// Without the empty icon, browsers ask for /favicon.ico and log an error.
export const metadata = { title: 'Seat booking', icons: { icon: 'data:,' } };

/** The page changes lang and dir when the user switches to Arabic. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}
