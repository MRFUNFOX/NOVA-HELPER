import { expect, it } from 'vitest';
import { aboutCapt, aboutGhetto, slang } from '../src/lib/slang';

it('капт — не «Война в гетто»', () => {
  expect(aboutCapt('меня убили на капте')).toBe(true);
  expect(aboutGhetto('меня убили на капте')).toBe(false);
  expect(aboutCapt('капитан полиции')).toBe(false);
  expect(aboutGhetto('ночью в гетто меня убили')).toBe(true);
});
it('слова игрока → слова правил', () => {
  expect(slang('отыгрываю что паспорт дома забыл')).toMatch(/отсутствие документов/);
  expect(slang('я был афк, меня убили')).toMatch(/режим во сне/);
  expect(slang('ехал и писал смс')).not.toMatch(/оскорбление/);
});
