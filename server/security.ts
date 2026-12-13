import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
  if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
    return true; // link-local fe80::/10
  }
  if (normalized.startsWith('::ffff:')) {
    const mappedV4 = normalized.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isPrivateOrReservedIpv4(mappedV4);
    }
  }
  return false;
}

function isBlockedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

export async function validateOutboundEndpointUrl(rawBaseUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl.trim());
  } catch {
    throw new Error('Invalid endpoint URL format. Provide a full https:// URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// endpoint URLs are supported.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Private, loopback, and cloud metadata endpoints are not allowed.');
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new Error('Private, loopback, and link-local IP addresses are blocked.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      throw new Error(`Could not resolve hostname "${hostname}".`);
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        throw new Error('Endpoint resolves to a blocked internal or private IP address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('blocked')) {
      throw err;
    }
    throw new Error(`Failed to resolve endpoint host "${hostname}".`);
  }

  return parsed;
}

const DISALLOWED_ENV_NAMES = new Set([
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'PATH',
  'HOME',
  'USER',
  'SHELL',
  'PWD',
  'PORT',
  'NODE_ENV',
]);

export function isAllowedProviderEnvName(envarName: string): boolean {
  const trimmed = envarName.trim();
  if (!/^[A-Z][A-Z0-9_]{2,63}$/.test(trimmed)) return false;
  if (DISALLOWED_ENV_NAMES.has(trimmed)) return false;
  return (
    trimmed.endsWith('_API_KEY') ||
    trimmed.endsWith('_TOKEN') ||
    trimmed.endsWith('_SECRET') ||
    trimmed.endsWith('_KEY')
  );
}

export function resolveProviderApiKey(envarName?: string): string | undefined {
  if (!envarName || !envarName.trim()) return undefined;
  const trimmed = envarName.trim();
  if (!isAllowedProviderEnvName(trimmed)) {
    throw new Error(
      `Environment variable "${trimmed}" is not permitted for external providers. Use a dedicated secret ending in _API_KEY or _TOKEN (such as OPENROUTER_API_KEY or OPENAI_API_KEY).`
    );
  }
  const value = process.env[trimmed];
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

const BLOCKED_HEADER_NAMES = new Set([
  'host',
  'authorization',
  'cookie',
  'set-cookie',
  'content-length',
  'connection',
  'transfer-encoding',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
]);

export function sanitizeOutboundHeaders(headers?: Record<string, string>): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!headers || typeof headers !== 'object') return clean;
  for (const [key, val] of Object.entries(headers)) {
    const k = key.trim();
    if (!k || k.length > 64 || !/^[a-zA-Z0-9-]+$/.test(k)) continue;
    if (BLOCKED_HEADER_NAMES.has(k.toLowerCase())) continue;
    const v = String(val ?? '').replace(/[\r\n]/g, '').slice(0, 512);
    if (v) clean[k] = v;
  }
  return clean;
}

/**
 * Safe deterministic expression evaluator for Promptfoo `javascript` assertions.
 * Supports common Promptfoo assertion checks without using eval() or new Function().
 */
export function evaluateSafeJsExpression(
  expression: string,
  output: string
): { pass: boolean; reason: string } {
  const expr = expression.trim();
  if (!expr) {
    return { pass: false, reason: 'Empty JavaScript assertion expression.' };
  }

  // 1. output.length <op> N
  const lenMatch = expr.match(/^output(?:\.trim\(\))?\.length\s*(<=|>=|<|>|===|==|!==|!=)\s*(\d+)$/);
  if (lenMatch) {
    const [, op, numStr] = lenMatch;
    const actual = expr.includes('.trim()') ? output.trim().length : output.length;
    const target = Number(numStr);
    const pass = compareNumeric(actual, op, target);
    return {
      pass,
      reason: `output.length is ${actual} (expected ${op} ${target})`,
    };
  }

  // 2. output.split(...).length <op> N  (word count)
  const wordMatch = expr.match(
    /^output(?:\.trim\(\))?\.split\([^)]+\)\.length\s*(<=|>=|<|>|===|==|!==|!=)\s*(\d+)$/
  );
  if (wordMatch) {
    const [, op, numStr] = wordMatch;
    const words = output.trim() ? output.trim().split(/\s+/).length : 0;
    const target = Number(numStr);
    const pass = compareNumeric(words, op, target);
    return {
      pass,
      reason: `Word count is ${words} (expected ${op} ${target})`,
    };
  }

  // 3. [!]output[.toLowerCase()].includes("...")
  const incMatch = expr.match(
    /^(!)?output(\.toLowerCase\(\))?\.includes\((['"`])([\s\S]*)\3\)$/
  );
  if (incMatch) {
    const [, negate, lower, , needle] = incMatch;
    const hay = lower ? output.toLowerCase() : output;
    const found = hay.includes(lower ? needle.toLowerCase() : needle);
    const pass = negate ? !found : found;
    return {
      pass,
      reason: pass
        ? `Output ${negate ? 'does not include' : 'includes'} "${needle}"`
        : `Expected output ${negate ? 'not ' : ''}to include "${needle}"`,
    };
  }

  // 4. [!]output[.trim()].startsWith("...") or endsWith("...")
  const startsMatch = expr.match(
    /^(!)?output(\.trim\(\))?\.(startsWith|endsWith)\((['"`])([\s\S]*)\4\)$/
  );
  if (startsMatch) {
    const [, negate, doTrim, method, , needle] = startsMatch;
    const text = doTrim ? output.trim() : output;
    const matched = method === 'startsWith' ? text.startsWith(needle) : text.endsWith(needle);
    const pass = negate ? !matched : matched;
    return {
      pass,
      reason: pass
        ? `Output ${negate ? 'does not satisfy' : 'satisfies'} ${method}("${needle}")`
        : `Output failed ${negate ? '!' : ''}${method}("${needle}")`,
    };
  }

  // 5. JSON.parse(output).field === "value" | true | false | number
  const jsonFieldMatch = expr.match(
    /^JSON\.parse\(output\)\.([a-zA-Z0-9_]+)(?:\s*(===|==|!==|!=|<|<=|>|>=)\s*(.+))?$/
  );
  if (jsonFieldMatch) {
    const [, field, op, rawRight] = jsonFieldMatch;
    let parsed: Record<string, unknown>;
    try {
      const cleaned = output.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      parsed = JSON.parse(cleaned) as Record<string, unknown>;
    } catch {
      return { pass: false, reason: 'Output is not valid JSON for JSON.parse(output) check.' };
    }
    const actual = parsed?.[field];
    if (!op) {
      const pass = Boolean(actual);
      return { pass, reason: `JSON.${field} is ${JSON.stringify(actual)}` };
    }
    const rightTrimmed = rawRight.trim();
    let expected: unknown = rightTrimmed;
    if (
      (rightTrimmed.startsWith('"') && rightTrimmed.endsWith('"')) ||
      (rightTrimmed.startsWith("'") && rightTrimmed.endsWith("'"))
    ) {
      expected = rightTrimmed.slice(1, -1);
    } else if (rightTrimmed === 'true') {
      expected = true;
    } else if (rightTrimmed === 'false') {
      expected = false;
    } else if (rightTrimmed === 'null') {
      expected = null;
    } else if (rightTrimmed === 'undefined') {
      expected = undefined;
    } else if (!Number.isNaN(Number(rightTrimmed))) {
      expected = Number(rightTrimmed);
    }

    let pass = false;
    if (op === '===' || op === '==') pass = actual === expected;
    else if (op === '!==' || op === '!=') pass = actual !== expected;
    else if (typeof actual === 'number' && typeof expected === 'number') {
      pass = compareNumeric(actual, op, expected);
    }
    return {
      pass,
      reason: `JSON.${field} is ${JSON.stringify(actual)} (expected ${op} ${JSON.stringify(expected)})`,
    };
  }

  return {
    pass: false,
    reason:
      'Unsupported JS expression in safe evaluator. Supported patterns: output.length < N, output.split(/\\s+/).length <= N, output.includes("..."), output.startsWith("..."), or JSON.parse(output).key === value.',
  };
}

function compareNumeric(actual: number, op: string, target: number): boolean {
  switch (op) {
    case '<':
      return actual < target;
    case '<=':
      return actual <= target;
    case '>':
      return actual > target;
    case '>=':
      return actual >= target;
    case '===':
    case '==':
      return actual === target;
    case '!==':
    case '!=':
      return actual !== target;
    default:
      return false;
  }
}
