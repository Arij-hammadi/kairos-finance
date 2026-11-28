/**
 * Illustrative blocklist of anonymizing network ranges (known Tor exit node prefixes).
 * Production systems would use a continuously updated feed (e.g. the Tor Project exit list
 * or threat intelligence), not a static list. A match raises risk; it does not block.
 */
const BLOCKED_IPV4_PREFIXES: readonly string[] = [
  '185.220.100.',
  '185.220.101.',
  '185.220.102.',
  '171.25.193.',
  '199.249.230.',
];

export function isBlocklisted(ip: string | null): boolean {
  if (!ip) return false;
  return BLOCKED_IPV4_PREFIXES.some((prefix) => ip.startsWith(prefix));
}
