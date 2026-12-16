import { describe, expect, it } from 'vitest';
import { resolveTheme } from './index';
import { tankTheme } from './tank';
import { valleyTheme } from './valley';

describe('resolveTheme', () => {
  it('resolves a registered scene', () => {
    expect(resolveTheme(new URLSearchParams('theme=valley'))).toBe(valleyTheme);
    expect(resolveTheme(new URLSearchParams('theme=tank'))).toBe(tankTheme);
  });

  it('falls back to the valley when no scene is named', () => {
    expect(resolveTheme(new URLSearchParams())).toBe(valleyTheme);
    expect(resolveTheme(new URLSearchParams('theme='))).toBe(valleyTheme);
  });

  it('falls back for inherited keys a plain object would answer to', () => {
    for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(resolveTheme(new URLSearchParams(`theme=${key}`))).toBe(valleyTheme);
    }
  });
});