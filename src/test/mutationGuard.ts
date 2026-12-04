import { expect } from 'vitest';
import type { Tag } from '../domain/types';

export function assertSameDictionaryOnly(sourceDictId: string, candidates: Tag[]): void {
  for (const candidate of candidates) {
    expect(candidate.dictId, `候选 ${candidate.id} 属于 ${candidate.dictId}，应为 ${sourceDictId}`).toBe(sourceDictId);
  }
}

export function assertNoCrossDictionary(sourceDictId: string, candidates: Tag[]): number {
  const leaks = candidates.filter((candidate) => candidate.dictId !== sourceDictId);
  expect(leaks.map((candidate) => candidate.id)).toEqual([]);
  return leaks.length;
}
