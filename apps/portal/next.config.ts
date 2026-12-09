import type { NextConfig } from 'next';

// Every staff page shows live patient data for the signed-in user, so nothing is
// prerendered or cached: pages render per request (cookies() makes them dynamic).
const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ['@hospital/shared'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};

export default nextConfig;
