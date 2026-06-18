/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    // Pas de configuration ESLint dédiée au MVP ; le typage est vérifié par tsc/next build.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
