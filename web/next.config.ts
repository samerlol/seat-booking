import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  // The browser only talks to this page's own address. That way no CORS is needed, on any port.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
};

export default config;
