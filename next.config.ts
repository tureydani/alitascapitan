import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Turbopack's file tracing misses Prisma's native query engine binary, so
  // it never reaches the serverless function bundle on Vercel without this.
  outputFileTracingIncludes: {
    "/*": ["src/generated/prisma/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
