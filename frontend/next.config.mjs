/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // allow GLB assets served from /public/models
  outputFileTracingIncludes: { "/": ["./public/**/*"] },
  // Proxy API calls to the FastAPI backend (browser never needs localhost)
  async rewrites() {
    const backend =
      process.env.API_PROXY_TARGET || "http://127.0.0.1:8000";
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/api/docs", destination: `${backend}/api/docs` },
    ];
  },
};

export default nextConfig;
