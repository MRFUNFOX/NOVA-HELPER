import { expect, it } from 'vitest';
import { pathSteps } from '../src/lib/pins';

it('путь закрепа сокращается по шагам, смысл остаётся', () => {
  expect(pathSteps('Закон о статусе National Guard (NG) › Гл. I Общие положения')).toEqual([
    'Закон о статусе National Guard (NG) › Гл. I Общие положения', 'О статусе NG › Гл. I Общие положения', 'О статусе NG › Гл. I']);
  expect(pathSteps('О статусе Los Santos Police Department [LSPD]')).toEqual(['О статусе Los Santos Police Department [LSPD]', 'О статусе LSPD']);
  expect(pathSteps('О NG National Guard [NG]').at(-1)).toBe('О NG');
  expect(pathSteps('Уголовный кодекс › Часть I Общая часть')).toEqual(['Уголовный кодекс › Часть I Общая часть', 'Уголовный кодекс › Часть I', 'УК › Часть I']);
  expect(pathSteps('О взаимодействии государственных структур › Гл. II Зоны юрисдикции').at(-1)).toBe('О взаимодействии гос. структур › Гл. II');
  expect(pathSteps('Семьи › Общие правила семейных неофициальных организаций').at(-1)).toBe('Общие правила семейных неофиц. орг.');
  expect(pathSteps('Общие правила проекта')).toEqual(['Общие правила проекта']);
});
