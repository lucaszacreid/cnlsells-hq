import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: '5mb' } },
  async rewrites() { return [{ source: '/packing', destination: '/pickpack/index.html' }]; },
};
export default nextConfig;
