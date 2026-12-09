import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@qbrix/ui"],
  async redirects() {
    return [
      { source: "/loops", destination: "/", permanent: false },
      // links sent before the console moved to the root, in chat and email
      { source: "/next", destination: "/", permanent: false },
      { source: "/next/:path*", destination: "/:path*", permanent: false },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  // source maps are not uploaded yet, so stack traces stay minified until the
  // auth-token wiring lands. leaving upload enabled without a token only adds
  // a failing build step.
  sourcemaps: { disable: true },
});
