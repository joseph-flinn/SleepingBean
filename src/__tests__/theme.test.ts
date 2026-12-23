/**
 * Readability guard for palette tweaks: every foreground color must meet WCAG AA
 * contrast (4.5:1, the normal-text threshold) against every opaque surface it
 * can sit on, in both themes. The play/pause icon and logo use `textSecondary`
 * on `card`, which itself sits on `background`.
 */
import { darkTheme, lightTheme, type AppTheme } from '../theme';

const WCAG_AA = 4.5;

const FOREGROUNDS = ['text', 'textSecondary', 'textMuted'] as const;
const SURFACES = ['background', 'card'] as const;

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`expected an opaque #rrggbb color, got ${hex}`);
  const value = parseInt(match[1], 16);
  const [r, g, b] = [16, 8, 0].map((shift) => {
    const channel = ((value >> shift) & 0xff) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe.each<[string, AppTheme]>([
  ['light', lightTheme],
  ['dark', darkTheme],
])('%s theme', (_name, theme) => {
  const pairs = FOREGROUNDS.flatMap((fg) => SURFACES.map((bg) => [fg, bg] as const));

  it.each(pairs)('%s on %s meets WCAG AA contrast', (fg, bg) => {
    expect(contrast(theme.colors[fg], theme.colors[bg])).toBeGreaterThanOrEqual(WCAG_AA);
  });
});
