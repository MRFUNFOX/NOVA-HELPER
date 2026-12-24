import { expect, it } from 'vitest';
import { EXAM, EXAM_SHORT, examItems } from '../src/lib/exam';
it('короткий экзамен: 40 существующих вопросов без повторов, есть законы', () => {
  expect(new Set(EXAM_SHORT).size).toBe(40);
  expect(examItems(true)).toHaveLength(40);
  expect(examItems(true).filter((e) => e.scope === 'laws')).toHaveLength(8);
  expect(examItems()).toHaveLength(EXAM.length);
});
