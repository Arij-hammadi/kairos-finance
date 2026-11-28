/** Browser and OS families only: enough to detect a device change, nothing more. */
export interface UserAgentInfo {
  browser: string;
  os: string;
}

// Order matters: Edge and Opera also contain "Chrome", Chrome also contains "Safari".
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
  [/PowerShell\//, 'PowerShell'],
  [/curl\//, 'curl'],
];

const OPERATING_SYSTEMS: [RegExp, string][] = [
  [/Windows NT/, 'Windows'],
  [/Android/, 'Android'],
  [/iPhone|iPad|iOS/, 'iOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
];

function match(userAgent: string, rules: [RegExp, string][]): string {
  for (const [pattern, name] of rules) {
    if (pattern.test(userAgent)) return name;
  }
  return 'Other';
}

export function parseUserAgent(userAgent: string | undefined): UserAgentInfo {
  // Bounded input: an oversized header is never fully scanned.
  const value = (userAgent ?? '').slice(0, 512);
  return { browser: match(value, BROWSERS), os: match(value, OPERATING_SYSTEMS) };
}
