/**
 * Shared network validation, image fetching/compression, and safe ID/filename helpers.
 */

const userApprovedHosts = new Set<string>();
const userRejectedHosts = new Set<string>();

const TRUSTED_DOMAINS = [
  'jsonplaceholder.typicode.com',
  'reqres.in',
  'api.github.com',
  'amazonaws.com',
  's3.amazonaws.com',
  'cloudfront.net',
  'googleapis.com',
  'googleusercontent.com',
  'windows.net',
  'azureedge.net',
  'cloudinary.com',
  'imgix.net',
  'supabase.co',
  'onrender.com',
  'vercel.app',
];

const MAX_REMOTE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export function resetDomainDecisions(): void {
  userApprovedHosts.clear();
  userRejectedHosts.clear();
}

/**
 * Returns true if hostname resolves to a loopback, private, link-local, or non-routable literal.
 * Catches standard dotted-quad IPv4, decimal/hex/octal IPv4 forms, IPv6 loopback/ULA/link-local,
 * IPv4-mapped IPv6, and .local hostnames.
 */
export function isLocalOrPrivateHost(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase().trim().replace(/\.$/, '');
  if (!hostname) return true;

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === '0.0.0.0' ||
    hostname === '[::]' ||
    hostname === '[::1]' ||
    hostname === '::1' ||
    hostname === '::'
  ) {
    return true;
  }

  // Strip brackets for IPv6 checks
  const unbracketed = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (unbracketed.startsWith('::ffff:')) {
    const tail = unbracketed.slice(7);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(tail)) {
      return isLocalOrPrivateHost(tail);
    }
    return true;
  }

  // IPv6 ULA (fc00::/7) and link-local (fe80::/10)
  if (unbracketed.includes(':') && /^(fc|fd|fe[89ab])/i.test(unbracketed)) {
    return true;
  }

  // Single-integer decimal or hex IPv4 (e.g. 2130706433, 0x7f000001)
  if (/^\d+$/.test(unbracketed) || /^0x[0-9a-f]+$/i.test(unbracketed)) {
    return true;
  }

  // Dotted IPv4 (including octal/hex octets like 0177.0.0.1)
  const parts = unbracketed.split('.');
  if (parts.length === 4 && parts.every((p) => /^(0x[0-9a-f]+|\d+)$/i.test(p))) {
    const octets = parts.map((p) => {
      if (p.toLowerCase().startsWith('0x')) return parseInt(p, 16);
      if (p.length > 1 && p.startsWith('0')) return parseInt(p, 8);
      return parseInt(p, 10);
    });
    if (octets.some((n) => isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  }

  return false;
}

export class DomainRejectedError extends Error {
  hostname: string;
  constructor(message: string, hostname: string) {
    super(message);
    this.name = 'DomainRejectedError';
    this.hostname = hostname;
  }
}

export function isTrustedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  return (
    TRUSTED_DOMAINS.some((d) => h === d || h.endsWith('.' + d)) ||
    userApprovedHosts.has(h)
  );
}

/**
 * Validate a target URL before client-side fetch.
 * - Only allows http: / https:.
 * - Trusts exact hostname only (never broad 2-label suffixes like .co.uk or .github.io).
 * - Remembers both approvals and rejections for the session so batches don't spam prompts.
 */
export function validateTargetUrl(
  urlString: string,
  options: { allowPrompt?: boolean } = {}
): URL {
  const { allowPrompt = true } = options;

  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error('The target URL is invalid or not an absolute URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL must use http: or https: protocol.');
  }

  const hostname = parsed.hostname.toLowerCase().trim();
  if (!hostname) {
    throw new Error('The target URL is invalid or has an empty hostname.');
  }

  if (userRejectedHosts.has(hostname)) {
    throw new DomainRejectedError(
      `Requests to "${hostname}" were declined for this session.`,
      hostname
    );
  }

  if (isLocalOrPrivateHost(hostname)) {
    if (!userApprovedHosts.has(hostname)) {
      if (!allowPrompt || typeof window === 'undefined') {
        throw new DomainRejectedError(
          `Blocked private/local address "${hostname}".`,
          hostname
        );
      }
      const proceed = window.confirm(
        `Security Notice: The target URL points to a local or private address ("${hostname}").\nDo you want to trust "${hostname}" for this session?`
      );
      if (proceed) {
        userApprovedHosts.add(hostname);
      } else {
        userRejectedHosts.add(hostname);
        throw new DomainRejectedError(
          'Request cancelled by user due to private IP warning.',
          hostname
        );
      }
    }
    return parsed;
  }

  if (!isTrustedHostname(hostname)) {
    if (!allowPrompt || typeof window === 'undefined') {
      throw new DomainRejectedError(
        `Skipping untrusted domain "${hostname}".`,
        hostname
      );
    }
    const proceed = window.confirm(
      `Security Notice: Do you trust external domain "${hostname}" for this session?\n\nClick OK to allow requests to "${hostname}" for this session.`
    );
    if (proceed) {
      userApprovedHosts.add(hostname);
    } else {
      userRejectedHosts.add(hostname);
      throw new DomainRejectedError(
        'Request cancelled by user due to untrusted domain warning.',
        hostname
      );
    }
  }

  return parsed;
}

/**
 * Downscale and re-encode an image data URL to keep local/Firestore payloads manageable.
 */
export function compressImageDataUrl(
  dataUrl: string,
  maxDimension = 600,
  quality = 0.82
): Promise<string> {
  if (typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(dataUrl);
  }
  // Keep SVGs intact
  if (dataUrl.startsWith('data:image/svg+xml')) {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h || (w <= maxDimension && h <= maxDimension && dataUrl.length < 180_000)) {
        resolve(dataUrl);
        return;
      }
      const scale = Math.min(1, maxDimension / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const isPng = dataUrl.startsWith('data:image/png');
      const compressed = isPng
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', quality);
      // Prefer JPEG if PNG is still huge and has no need? Keep smaller result.
      if (isPng && compressed.length > 350_000) {
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        resolve(jpeg.length < compressed.length ? jpeg : compressed);
        return;
      }
      resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Download an image from a URL and convert it to a base64 Data URL.
 * Validates URL safety, MIME type, and payload size.
 */
export async function imageUrlToBase64(
  url: string,
  options: { allowPrompt?: boolean; compress?: boolean; maxBytes?: number } = {}
): Promise<string> {
  const { allowPrompt = true, compress = true, maxBytes = MAX_REMOTE_IMAGE_BYTES } = options;

  validateTargetUrl(url, { allowPrompt });

  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
    throw new Error(`URL did not return an image (received ${contentType.split(';')[0]}).`);
  }

  const blob = await res.blob();
  if (blob.size > maxBytes) {
    throw new Error(`Image exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))}MB).`);
  }
  if (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') {
    throw new Error(`Downloaded file is not an image (type: ${blob.type}).`);
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read image blob'));
    reader.readAsDataURL(blob);
  });

  if (!rawDataUrl.startsWith('data:image/')) {
    throw new Error('Downloaded content is not a valid image data URL.');
  }

  return compress ? compressImageDataUrl(rawDataUrl, 600, 0.82) : rawDataUrl;
}

/**
 * Concurrency-capped async mapper that preserves result ordering.
 */
export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let currentIndex = 0;

  async function worker(): Promise<void> {
    while (currentIndex < items.length) {
      const index = currentIndex++;
      results[index] = await fn(items[index], index);
    }
  }

  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
