import type { NextConfig } from 'next';

const nextConfig: NextConfig = process.env.WELLBEING_BROWSER_TEST ? { devIndicators: false } : {};

export default nextConfig;
