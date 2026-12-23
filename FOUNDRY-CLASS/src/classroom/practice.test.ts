import { describe, expect, it } from 'vitest';
import { checkMultipleChoice, checkWrittenAnswer, practiceQuestion } from './practice';

describe('practice question feedback', () => {
  it('accepts only the producers answer as correct', () => {
    expect(checkMultipleChoice('Producers').correct).toBe(true);
    expect(checkMultipleChoice('Decomposers').correct).toBe(false);
    expect(checkMultipleChoice('Decomposers').message).toContain(practiceQuestion.explanation);
  });

  it('rejects an empty written answer', () => {
    expect(checkWrittenAnswer('   ').message).toBe('Write a short response before checking your answer.');
  });

  it('recognizes an energy explanation in a written answer', () => {
    expect(checkWrittenAnswer('Energy becomes less available to other species.').correct).toBe(true);
    expect(checkWrittenAnswer('The weather changes.').correct).toBe(false);
  });
});
