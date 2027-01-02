import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// Source-level guard: every touchable declares a role and every raw input a label,
// so a new control cannot ship invisible to screen readers (issue #56).
const dirs = ['screens', 'components'].map((d) => new URL(`../${d}/`, import.meta.url));

function openingTags(src: string, name: string): string[] {
  const tags: string[] = [];
  for (const m of src.matchAll(new RegExp(`<${name}\b`, 'g'))) {
    let i = m.index! + m[0].length;
    let depth = 0;
    let quote: string | null = null;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) { if (c === quote) quote = null; }
      else if (c === '"' || c === "'" || c === '`') quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    tags.push(src.slice(m.index!, i));
  }
  return tags;
}

const files = dirs.flatMap((dir) =>
  readdirSync(dir).filter((f) => f.endsWith('.tsx')).map((f) => ({ f, src: readFileSync(new URL(f, dir), 'utf8') })));

test('every Pressable declares an accessibilityRole', () => {
  for (const { f, src } of files) {
    for (const tag of openingTags(src, 'Pressable')) {
      assert.ok(tag.includes('accessibilityRole'), `${f}: ${tag.slice(0, 80).replace(/\s+/g, ' ')}`);
    }
  }
});

test('phone nav shows section names and the web app draws a focus ring', () => {
  const home = readFileSync(new URL('../screens/HomeScreen.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(home, /styles\.phoneLabel/);
  assert.match(home, />Profile</);
  assert.match(app, /:focus\{outline:2px solid \$\{colors\.ink\}/);
});

test('sign-in announces messages, submits on Enter, and names password fields', () => {
  const src = readFileSync(new URL('../screens/AuthScreen.tsx', import.meta.url), 'utf8');
  assert.match(src, /accessibilityRole="alert"/);
  assert.match(src, /accessibilityLiveRegion="polite"/);
  assert.match(src, /onSubmitEditing=\{submit\}/);
  assert.match(src, /current-password/);
  assert.match(src, /new-password/);
  assert.match(src, /styles\.success/);
  assert.match(src, /styles\.error/);
});

test('profile has overview and settings, and keeps the existing controls', () => {
  const src = readFileSync(new URL('../screens/ProfileScreen.tsx', import.meta.url), 'utf8');
  assert.match(src, /'Overview'/);
  assert.match(src, /'Settings'/);
  assert.match(src, /#settings/);
  assert.match(src, />Account</);
  assert.match(src, />Study rewards</);
  assert.match(src, />Notifications</);
  assert.match(src, /Edit image/);
  assert.doesNotMatch(src, /Edit profile/);
  assert.match(src, /Email cannot be changed/);
  assert.match(src, /accessibilityLabel="Dark mode"/);
  assert.match(src, /MIN_WEEKLY_GOAL/);
  assert.match(src, /MAX_WEEKLY_GOAL/);
  assert.doesNotMatch(src, /Youssef|1,240|Database report|Quiz master/);
});

test('upcoming lists every open item after the counts and filters', () => {
  const src = readFileSync(new URL('../screens/UpcomingScreen.tsx', import.meta.url), 'utf8');
  assert.match(src, /Due this week/);
  assert.match(src, /groupUpcoming\(shown\)/);
  assert.doesNotMatch(src, /splitFeatured/);
  assert.doesNotMatch(src, /This is the only item in this view/);
});

test('plan settings label the study window and confirm before replacing sessions', () => {
  const plan = readFileSync(new URL('../screens/PlanScreen.tsx', import.meta.url), 'utf8');
  assert.match(plan, /Earliest start hour/);
  assert.match(plan, /Latest end hour/);
  assert.match(plan, /replaceConfirmText/);
  assert.doesNotMatch(plan, /o'clock/);
});

test('every raw TextInput has an accessibilityLabel or is spread from Field', () => {
  for (const { f, src } of files) {
    for (const tag of openingTags(src, 'TextInput')) {
      assert.ok(tag.includes('accessibilityLabel'), `${f}: ${tag.slice(0, 80).replace(/\s+/g, ' ')}`);
    }
  }
});
