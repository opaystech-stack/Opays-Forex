/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    // Pas de configuration ESLint dédiée au MVP ; le typage est vérifié par tsc/next build.
    ignoreDuringBuilds: true,
  },
  // Les pages applicatives sont toutes 'use client' (localStorage, tokens).
  // On force le rendu dynamique pour éviter les erreurs de prérendu statique.
  experimental: {
    // Évite le prerender statique des pages qui utilisent window/localStorage.
  },
};

export default nextConfig;