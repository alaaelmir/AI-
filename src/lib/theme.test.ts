import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contrast, dark, light } from './theme.ts';

function check(name: string, colors: typeof light) {
  const surfaces = [colors.card, colors.cream, colors.warm, colors.wash];
  for (const text of [colors.ink, colors.muted, colors.coral, colors.green, colors.teal, colors.danger, colors.accent]) {
    for (const bg of surfaces) {
      assert.ok(contrast(text, bg) >= 4.5, `${name}: ${text} on ${bg}`);
    }
  }
  assert.ok(contrast(colors.onAccent, colors.coral) >= 4.5, `${name}: button text on coral`);
  assert.ok(contrast(colors.onAccent, colors.accent) >= 4.5, `${name}: button text on accent`);
  for (const bg of Object.values(colors.tint)) {
    for (const text of [colors.ink, colors.muted]) assert.ok(contrast(text, bg) >= 4.5, `${name}: ${text} on tint ${bg}`);
  }
  // Assignment is a true yellow by request: a darker one reads as brown. It is named in the legend.
  const { assignment: _yellow, ...marks } = colors.kind;
  for (const mark of Object.values(marks)) {
    for (const bg of [colors.card, colors.tint.pink]) assert.ok(contrast(mark, bg) >= 3, `${name}: calendar mark ${mark} on ${bg}`);
  }
  const { flame } = colors;
  assert.ok(contrast(flame.text, colors.card) >= 4.5, `${name}: streak caption`);
  for (const bg of [flame.outer, flame.inner]) assert.ok(contrast(flame.number, bg) >= 4.5, `${name}: number on flame`);
  const { side } = colors;
  for (const text of [side.text, side.muted, side.brand]) assert.ok(contrast(text, side.bg) >= 4.5, `${name}: ${text} on sidebar`);
  assert.ok(contrast(side.onText, side.on) >= 4.5, `${name}: current page in sidebar`);
  for (const chip of colors.chips) {
    assert.ok(contrast(chip.fg, chip.bg) >= 4.5, `${name}: chip ${chip.fg} on ${chip.bg}`);
    assert.ok(contrast(chip.fg, colors.card) >= 4.5, `${name}: chip ${chip.fg} on card`);
    assert.ok(contrast(colors.onAccent, chip.fg) >= 4.5, `${name}: selected chip text`);
  }
}

test('light and dark palettes meet WCAG AA contrast', () => {
  check('light', light);
  check('dark', dark);
});

test('screens do not hardcode colours', () => {
  const dir = new URL('../screens/', import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
    const src = readFileSync(new URL(file, dir), 'utf8');
    assert.equal(src.match(/['"]#[0-9a-fA-F]{3,8}['"]/g), null, `${file} has a hardcoded colour`);
  }
});

test('components take their colours from the theme', () => {
  const dir = new URL('../components/', import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
    const src = readFileSync(new URL(file, dir), 'utf8');
    assert.equal(src.match(/['"]#[0-9a-fA-F]{3,8}['"]/g), null, `${file} has a hardcoded colour`);
    const design = src.match(/import \{([^}]*)\} from '\.\.\/lib\/design'/)?.[1] ?? '';
    assert.equal(design.match(/\b(ink|muted|cream|card|line|accent|coral|green|teal|cardShadow|chipTone)\b/), null, `${file} imports a light-only colour`);
  }
});
