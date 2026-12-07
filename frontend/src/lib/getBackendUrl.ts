/**
 * Dynamically determines the backend URL based on the current hostname.
 * This allows the app to work when accessed from different machines on the network.
 * For Vercel deployment, uses the deployed backend URL.
 */

const DEFAULT_BACKEND_PORT = "5000";

/** Live droplet: frontend :3001, API :5002. Local dev stays on port 5000. */
const DEPLOYED_BACKEND_BY_HOST: Record<string, string> = {
  "167.172.196.0": "http://167.172.196.0:5002",
};

function deployedBackendUrl(hostname?: string | null): string | null {
  if (!hostname) return null;
  return DEPLOYED_BACKEND_BY_HOST[hostname] || null;
}

function parseUrlHostname(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1";
}

function isPrivateLanHost(host: string): boolean {
  return (
    host.startsWith("192.168.") ||
    host.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/** Prefer backend on the same machine the browser used to open the app (avoids stale .env LAN IPs). */
function backendUrlForBrowserPage(): string | null {
  if (typeof window === "undefined") return null;

  const pageHost = window.location.hostname;
  const protocol = window.location.protocol === "https:" ? "https:" : "http:";

  if (isLoopbackHost(pageHost)) {
    return `http://127.0.0.1:${DEFAULT_BACKEND_PORT}`;
  }

  if (isPrivateLanHost(pageHost)) {
    return `${protocol}//${pageHost}:${DEFAULT_BACKEND_PORT}`;
  }

  return null;
}

function envBackendUrl(): string | null {
  return process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_BACKEND_URL || null;
}

function shouldIgnoreEnvForBrowser(envUrl: string): boolean {
  if (typeof window === "undefined") return false;

  const pageHost = window.location.hostname;
  const envHost = parseUrlHostname(envUrl);
  if (!envHost) return false;

  // Opening the app on localhost should not call a remote LAN IP from .env.local.
  if (isLoopbackHost(pageHost) && !isLoopbackHost(envHost)) {
    console.warn(
      `[getBackendUrl] Ignoring env API URL (${envUrl}) while frontend runs on ${pageHost}; using local backend.`
    );
    return true;
  }

  // On a LAN IP, ignore a different stale LAN IP in env (e.g. 192.168.13.154 vs .166).
  if (isPrivateLanHost(pageHost) && isPrivateLanHost(envHost) && envHost !== pageHost) {
    console.warn(
      `[getBackendUrl] Ignoring stale env API host ${envHost}; using ${pageHost}:${DEFAULT_BACKEND_PORT}.`
    );
    return true;
  }

  // Network access must not use localhost from env.
  if (!isLoopbackHost(pageHost) && isLoopbackHost(envHost)) {
    console.warn("[getBackendUrl] Ignoring localhost API URL for network access.");
    return true;
  }

  return false;
}

/** Keep API scheme in sync with the page (HTTPS page must not call HTTP API — mixed content). */
function matchPageProtocol(url: string): string {
  if (typeof window === "undefined") return url;
  try {
    const u = new URL(url);
    if (window.location.protocol === "https:" && u.protocol === "http:") {
      u.protocol = "https:";
      return u.toString().replace(/\/$/, "");
    }
    if (window.location.protocol === "http:" && u.protocol === "https:") {
      u.protocol = "http:";
      return u.toString().replace(/\/$/, "");
    }
  } catch {
    /* ignore */
  }
  return url;
}

export function getBackendUrl(): string {
  if (typeof window !== "undefined") {
    const deployed = deployedBackendUrl(window.location.hostname);
    if (deployed) return matchPageProtocol(deployed);
  }

  const envUrl = envBackendUrl();
  if (envUrl) {
    if (typeof window !== "undefined") {
      if (!shouldIgnoreEnvForBrowser(envUrl)) {
        const matched = matchPageProtocol(envUrl);
        console.log("[getBackendUrl] Using env API URL:", matched);
        return matched;
      }
    } else {
      console.log("[getBackendUrl] Using env API URL:", envUrl);
      return envUrl;
    }
  }

  const browserUrl = backendUrlForBrowserPage();
  if (browserUrl) {
    console.log("[getBackendUrl] Using browser-derived URL:", browserUrl);
    return browserUrl;
  }

  const isVercelDeployment =
    typeof window !== "undefined"
      ? window.location.hostname.includes("vercel.app") || window.location.hostname.includes("vercel.com")
      : process.env.VERCEL || process.env.VERCEL_URL || process.env.NEXT_PUBLIC_VERCEL_URL;

  if (isVercelDeployment && !envUrl) {
    console.warn(
      "[getBackendUrl] Using hardcoded backend URL. Set NEXT_PUBLIC_BACKEND_URL in Vercel environment variables."
    );
    const url = "https://mern-stack-dtgy.vercel.app";
    console.log("[getBackendUrl] Vercel deployment detected, using backend URL:", url);
    return url;
  }

  console.log("[getBackendUrl] Server-side fallback to 127.0.0.1:5000");
  return `http://127.0.0.1:${DEFAULT_BACKEND_PORT}`;
}

/** Resolve backend URL for Next.js API routes (uses request Host when env points at localhost). */
export function getBackendUrlFromRequestHost(hostHeader?: string | null): string {
  const hostname = hostHeader?.split(":")[0];
  const deployed = deployedBackendUrl(hostname);
  if (deployed) return deployed;

  const envUrl = envBackendUrl();
  if (hostname && !isLoopbackHost(hostname)) {
    if (!envUrl || isLoopbackHost(parseUrlHostname(envUrl) || "")) {
      return `http://${hostname}:${DEFAULT_BACKEND_PORT}`;
    }
    const envHost = parseUrlHostname(envUrl);
    if (envHost && isPrivateLanHost(hostname) && isPrivateLanHost(envHost) && envHost !== hostname) {
      return `http://${hostname}:${DEFAULT_BACKEND_PORT}`;
    }
  }
  return envUrl || `http://127.0.0.1:${DEFAULT_BACKEND_PORT}`;
}
