import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (file: string) =>
  fs.readFileSync(fileURLToPath(new URL(`../../../${file}`, import.meta.url)), 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .trim();

describe('third-party notices', () => {
  const notices = read('THIRD-PARTY-NOTICES.txt');

  it.each([
    'packages/vscode/THIRD-PARTY-NOTICES.txt',
    'packages/webstorm/src/main/resources/META-INF/THIRD-PARTY-NOTICES.txt',
  ])('%s matches the root copy', (file) => {
    expect(read(file)).toBe(notices);
  });

  it.each([
    'node_modules/typescript/LICENSE.txt',
    'node_modules/typescript/ThirdPartyNoticeText.txt',
    'node_modules/picocolors/LICENSE',
  ])('includes the current text of %s', (file) => {
    expect(notices.includes(read(file))).toBe(true);
  });
});
