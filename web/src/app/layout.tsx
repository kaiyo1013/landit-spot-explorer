import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Landit Spot Explorer',
  description: 'スポットを地図で探索するアプリケーション',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ja"><body>{children}</body></html>;
}

