import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Pin the project root so a lockfile in a parent directory is never picked up instead.
  turbopack: {
    root: __dirname,
  },
  experimental: {
    // A restored .next/cache can serve stale compiled CSS on fresh builds, so start production builds cold.
    turbopackFileSystemCacheForBuild: false,
    optimizePackageImports: ['framer-motion', 'motion'],
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
    // Don't optimize external favicon URLs
    unoptimized: process.env.NODE_ENV === 'development',
  },
  // Suppress favicon fetch errors in development
  onDemandEntries: {
    maxInactiveAge: 60 * 1000, // Increased to 60 seconds to prevent page disposal when switching tabs
    pagesBufferLength: 5, // Increased buffer to keep more pages in memory
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: 'https://history.valyu.ai',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
