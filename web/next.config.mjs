/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The integration helper lives in ../helper and is shared with the scripts.
  experimental: { externalDir: true },
  typescript: { ignoreBuildErrors: false },
};
export default nextConfig;
