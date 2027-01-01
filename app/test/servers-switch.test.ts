import { expect, it } from 'vitest';
import { buildIndex, search } from '../src/lib/search';
import type { RuleDocument } from '@shared/types';

const node = (id: string, text: string) => ({ id, kind: 'point', number: '1', text, children: [], punishments: [], annotations: [], amendments: [] });
const doc = (id: string, text: string) => ({ id, title: id, children: [node(`${id}#1`, text)] }) as unknown as RuleDocument;

it('повторная сборка поиска берёт уже разобранные документы и не путает серверы', () => {
  const common = doc('rules', 'Запрещён обман'), a = doc('a', 'Штраф за маску'), b = doc('b', 'Арест за угон');
  const first = buildIndex([common, a]);
  expect(search(first, 'маску')).toHaveLength(1);
  const second = buildIndex([common, b]);
  expect(search(second, 'маску')).toHaveLength(0);
  expect(search(second, 'угон')[0]!.entry.doc.id).toBe('b');
  expect(second.entries[0]).toBe(first.entries[0]);
  expect(buildIndex([common, a]).byId.get('a#1')!.doc.id).toBe('a');
});
