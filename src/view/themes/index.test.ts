import { describe, expect, it } from 'vitest';
import { resolveTheme } from './index';
import { skylineTheme } from './skyline';
import { tankTheme } from './tank';
import { valleyTheme } from './valley';

describe('resolveTheme', () => {
  it('resolves a registered scene', () => {
    expect(resolveTheme(new URLSearchParams('theme=valley'))).toBe(valleyTheme);
    expect(resolveTheme(new URLSearchParams('theme=tank'))).toBe(tankTheme);
    expect(resolveTheme(new URLSearchParams('theme=skyline'))).toBe(skylineTheme);
  });

  it('falls back to the aquarium when no scene is named', () => {
    expect(resolveTheme(new URLSearchParams())).toBe(tankTheme);
    expect(resolveTheme(new URLSearchParams('theme='))).toBe(tankTheme);
  });

  it('falls back for inherited keys a plain object would answer to', () => {
    for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(resolveTheme(new URLSearchParams(`theme=${key}`))).toBe(tankTheme);
    }
  });
});