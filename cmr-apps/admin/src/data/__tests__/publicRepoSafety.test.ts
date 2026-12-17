import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// This app lives in a public repository. These checks stop local environment
// details from reaching it.
const appRoot = resolve(__dirname, '../../..');

function filesUnder(dir: string): string[] {
  const root = join(appRoot, dir);
  if (!existsSync(root)) return [];
  return readdirSync(root).flatMap((name) => {
    const path = join(root, name);
    return statSync(path).isDirectory() ? filesUnder(relative(appRoot, path)) : [path];
  });
}

const placeholderHosts = new Set(['org', 'org0', 'org12345']);

describe('public repository safety', () => {
  it('keeps local CMR settings out of Git', () => {
    const ignored = readFileSync(join(appRoot, '.gitignore'), 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim());

    expect(ignored).toContain('ms.config.json');
    expect(ignored).toContain('.ms/packed/');
  });

  it('has no real Dataverse URLs in generated files or schemas', () => {
    const leaks = [...filesUnder('generated'), ...filesUnder('.ms/schemas')].flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/([a-z0-9-]+)\.(?:api\.)?crm\d*\.dynamics\.com/gi)]
        .filter((match) => !placeholderHosts.has(match[1].toLowerCase()))
        .map((match) => `${relative(appRoot, file)}: ${match[0]}`),
    );

    expect(leaks).toEqual([]);
  });

  it('has no CMR app or environment IDs in generated files or schemas', () => {
    const leaks = [...filesUnder('generated'), ...filesUnder('.ms/schemas')].filter((file) =>
      /["']?(environmentId|appId)["']?\s*:\s*["'][0-9a-f]{8}-[0-9a-f]{4}-/i.test(readFileSync(file, 'utf8')),
    );

    expect(leaks.map((file) => relative(appRoot, file))).toEqual([]);
  });

  it('has no environment IDs in Power Platform API hosts', () => {
    const leaks = [...filesUnder('generated'), ...filesUnder('.ms/schemas')].flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/[0-9a-f]{20,}\.[0-9a-f]+\.environment\.api\.powerplatform\.com/gi)].map(
        (match) => `${relative(appRoot, file)}: ${match[0]}`,
      ),
    );

    expect(leaks).toEqual([]);
  });
});
