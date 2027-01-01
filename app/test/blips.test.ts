import { expect, it } from 'vitest';
import { BLIPS } from '../src/lib/blips';
import spots from '../src/lib/places.json';
it('у каждого места есть значок', () => { expect([...new Set(Object.values(spots).flat().map((p) => p[2] as string))].filter((t) => !BLIPS[t])).toEqual([]); });
