import type { MetadataRoute } from 'next';

// Lets students add the app to their home screen and open it without the browser's toolbars.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Wellbeing Challenge',
    short_name: 'Wellbeing',
    description: 'Small steps toward better wellbeing, together.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
