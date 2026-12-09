import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Care: staff portal',
  description: 'Schedules, check-in, results and EMR import for clinic staff.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
