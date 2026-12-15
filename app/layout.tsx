import type { Metadata, Viewport } from 'next';
import { getImageProps } from 'next/image';
import {
  challengeStatArtwork,
  podiumArtwork,
  rankingTrophy,
  terrierRibbon,
} from '../lib/student-artwork';
import { markSavedSessionScript } from '../lib/saved-session';
import './globals.css';
import './admin-parity.css';
import './ux-cleanup.css';

export const viewport: Viewport = { viewportFit: 'cover', themeColor: '#ffffff' };

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: 'Wellbeing Challenge',
  description: 'Small steps toward better wellbeing, together.',
  appleWebApp: { capable: true, title: 'Wellbeing', statusBarStyle: 'default' },
  openGraph: {
    title: 'Wellbeing Challenge',
    description: 'Small steps. Stronger together.',
    images: ['/og.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Wellbeing Challenge',
    description: 'Small steps. Stronger together.',
    images: ['/og.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { props: ribbon } = getImageProps({ ...terrierRibbon, alt: '' });
  return (
    // The script below adds data attributes to <html> before React hydrates it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: markSavedSessionScript }} />
        <link rel="preload" as="image" href="/home/sign-in-river.jpg" />
        <link
          rel="preload"
          as="image"
          imageSrcSet={ribbon.srcSet}
          imageSizes={ribbon.sizes}
          fetchPriority="high"
        />
        {[
          rankingTrophy,
          ...Object.values(challengeStatArtwork),
          ...podiumArtwork.flatMap(({ cup, medal }) => [cup, medal]),
        ].map((asset) => {
          const { props } = getImageProps({ ...asset, alt: '' });
          return (
            <link
              key={asset.src}
              rel="preload"
              as="image"
              href={props.srcSet ? undefined : props.src}
              imageSrcSet={props.srcSet}
              imageSizes={props.sizes}
              fetchPriority="low"
            />
          );
        })}
      </head>
      <body>{children}</body>
    </html>
  );
}
