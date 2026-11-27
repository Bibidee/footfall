/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // The integration helper lives in ../helper and is shared with the scripts.
  // viewTransition: Next 15.5 only bundles React's <ViewTransition> behind this flag (Vercel react-view-transitions skill).
  experimental: { externalDir: true, viewTransition: true },
  typescript: { ignoreBuildErrors: false },
};
export default nextConfig;
