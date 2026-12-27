import type { NextConfig } from "next";

function localSupabaseLanHostname() {
  const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!configuredUrl) return undefined;

  try {
    const hostname = new URL(configuredUrl).hostname;
    const octets = hostname.split(".").map(Number);
    const validIpv4 =
      octets.length === 4 &&
      octets.every(
        (octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255,
      );
    const isPrivateIpv4 =
      validIpv4 &&
      (octets[0] === 10 ||
        (octets[0] === 192 && octets[1] === 168) ||
        (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31));

    return isPrivateIpv4 ? hostname : undefined;
  } catch {
    return undefined;
  }
}

function configuredSupabaseConnectOrigins(): string[] {
  const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!configuredUrl) return [];

  try {
    const parsed = new URL(configuredUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return [];
    const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
    return [parsed.origin, `${wsProtocol}//${parsed.host}`];
  } catch {
    return [];
  }
}

export function buildContentSecurityPolicy(): string {
  const isDev = process.env.NODE_ENV === "development";
  const connectSources = ["'self'", ...configuredSupabaseConnectOrigins()];

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    isDev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : "script-src 'self' 'unsafe-inline'",
    `connect-src ${connectSources.join(" ")}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    ...(process.env.NODE_ENV === "production"
      ? ["upgrade-insecure-requests"]
      : []),
  ];

  return directives.join("; ");
}

const nextConfig: NextConfig = {
  typedRoutes: true,
  allowedDevOrigins: [localSupabaseLanHostname()].filter(
    (hostname): hostname is string => Boolean(hostname),
  ),
  async headers() {
    const securityHeaders = [
      {
        key: "Content-Security-Policy",
        value: buildContentSecurityPolicy(),
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
      },
      ...(process.env.NODE_ENV === "production"
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=63072000; includeSubDomains",
            },
          ]
        : []),
    ];

    const staticAssetCacheHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800",
      },
    ];

    const rules = [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/mascot/:path*",
        headers: staticAssetCacheHeaders,
      },
      {
        source: "/avatars/:path*",
        headers: staticAssetCacheHeaders,
      },
      {
        source: "/icons/:path*",
        headers: staticAssetCacheHeaders,
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
    // Public build metadata distinguishes the new deployment from the old one.
    const revision = process.env.VERCEL_GIT_COMMIT_SHA;
    if (revision && /^[a-f0-9]{40}$/.test(revision)) {
      rules.push({
        source: "/login",
        headers: [{ key: "x-cappy-hub-revision", value: revision }],
      });
    }
    return rules;
  },
};

export default nextConfig;
