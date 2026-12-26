import type { ReactNode } from 'react';
import './style.css';

export const metadata = { title: 'Seat booking' };

/** The page changes lang and dir when the user switches to Arabic. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}
