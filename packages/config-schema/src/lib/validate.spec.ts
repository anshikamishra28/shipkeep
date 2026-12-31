import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MAX_CONFIG_BYTES, parseShipkeepConfig, validateShipkeepConfig } from './validate.js';

const fixtures = join(import.meta.dirname, '..', '..', 'fixtures');

function list(kind: 'valid' | 'invalid'): string[] {
  return readdirSync(join(fixtures, kind))
    .filter((name) => name.endsWith('.yml'))
    .sort();
}

describe('golden fixtures', () => {
  const valid = list('valid');
  const invalid = list('invalid');

  it('has at least 20 valid and 30 invalid examples (PLAN M0.4)', () => {
    expect(valid.length).toBeGreaterThanOrEqual(20);
    expect(invalid.length).toBeGreaterThanOrEqual(30);
  });

  it.each(valid)('accepts valid/%s', (name) => {
    const result = parseShipkeepConfig(readFileSync(join(fixtures, 'valid', name), 'utf8'));
    expect(result).toMatchObject({ ok: true });
  });

  it.each(invalid)('rejects invalid/%s', (name) => {
    const result = parseShipkeepConfig(readFileSync(join(fixtures, 'invalid', name), 'utf8'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.length).toBeGreaterThan(0);
      for (const issue of result.issues) {
        expect(issue.message).not.toHaveLength(0);
      }
    }
  });
});

describe('parseShipkeepConfig', () => {
  it('reports YAML syntax errors at the root', () => {
    const result = parseShipkeepConfig('version: 1\nname: [unclosed');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.path).toBe('');
  });

  it('rejects duplicate keys', () => {
    const result = parseShipkeepConfig(
      'version: 1\nname: api\nname: other\nbuild:\n  type: dockerfile\nrun:\n  port: 1\n',
    );
    expect(result.ok).toBe(false);
  });

  it('rejects oversized documents', () => {
    const result = parseShipkeepConfig(`version: 1\nname: api\n# ${'x'.repeat(300_000)}`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.message).toContain('bytes');
  });

  it('measures the input limit in UTF-8 bytes rather than characters', () => {
    const header = 'version: 1\nname: api\nbuild:\n  type: dockerfile\nrun:\n  port: 3000\n# ';
    const count = Math.floor(MAX_CONFIG_BYTES * 0.75);
    const multibyte = `${header}${'é'.repeat(count)}\n`;
    const ascii = `${header}${'e'.repeat(count)}\n`;

    expect(multibyte.length).toBeLessThanOrEqual(MAX_CONFIG_BYTES);
    expect(ascii.length).toBe(multibyte.length);
    expect(new TextEncoder().encode(multibyte).length).toBeGreaterThan(MAX_CONFIG_BYTES);

    const rejected = parseShipkeepConfig(multibyte);
    expect(rejected).toEqual({
      ok: false,
      issues: [{ path: '', message: `document exceeds ${String(MAX_CONFIG_BYTES)} bytes` }],
    });
    expect(parseShipkeepConfig(ascii)).toMatchObject({ ok: true });
  });

  it('keeps YAML 1.1 booleans as strings', () => {
    const result = parseShipkeepConfig(
      'version: 1\nname: api\nbuild:\n  type: dockerfile\nrun:\n  port: 1\nenv:\n  FLAG: yes\n',
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.config.env?.['FLAG']).toBe('yes');
  });
});

describe('validateShipkeepConfig', () => {
  it('names unknown keys and their location', () => {
    const result = validateShipkeepConfig({
      version: 1,
      name: 'api',
      build: { type: 'dockerfile' },
      run: { port: 3000, prot: 1 },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues).toContainEqual({ path: '/run', message: 'unknown key "prot"' });
    }
  });

  it('rejects non-object documents', () => {
    expect(validateShipkeepConfig(null).ok).toBe(false);
    expect(validateShipkeepConfig('version: 1').ok).toBe(false);
    expect(validateShipkeepConfig([]).ok).toBe(false);
  });

  it('accepts a 128-character Dockerfile stage name and rejects 129', () => {
    const configWithTarget = (target: string) => ({
      version: 1,
      name: 'shop-api',
      build: { type: 'dockerfile', target },
      run: { port: 3001 },
    });

    expect(validateShipkeepConfig(configWithTarget('a'.repeat(128)))).toMatchObject({ ok: true });

    const tooLong = validateShipkeepConfig(configWithTarget('a'.repeat(129)));
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) {
      expect(tooLong.issues.some((issue) => issue.path === '/build/target')).toBe(true);
    }
  });
});
