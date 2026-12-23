import { describe, expect, it } from 'vitest';
import { evaluateQuestion } from '@shared-engines/questionEngine';
import { fixtureQuestions, FIXTURE_LABEL } from './practiceFixtures';

describe('shared question engine integration', () => {
  it('evaluates correct multiple-choice answer as correct', () => {
    const question = fixtureQuestions.find(q => q.id === 'fix-eco-01')!;
    const result = evaluateQuestion(question, 'Producers');
    expect(result.status).toBe('correct');
  });

  it('evaluates incorrect multiple-choice answer as incorrect', () => {
    const question = fixtureQuestions.find(q => q.id === 'fix-eco-01')!;
    const result = evaluateQuestion(question, 'Decomposers');
    expect(result.status).toBe('incorrect');
  });

  it('short-answer questions go to manual-review', () => {
    const question = fixtureQuestions.find(q => q.id === 'fix-eco-03')!;
    const result = evaluateQuestion(question, 'Without predators, prey populations grow unchecked.');
    expect(result.status).toBe('manual-review');
  });

  it('correct answer follows branch target when defined', () => {
    const question = fixtureQuestions.find(q => q.id === 'fix-eco-01')!;
    const result = evaluateQuestion(question, 'Producers');
    expect(result.next).toBe('fix-eco-02');
  });

  it('fixture label is not empty', () => {
    expect(FIXTURE_LABEL.length).toBeGreaterThan(0);
  });

  it('all fixture questions have required fields', () => {
    for (const q of fixtureQuestions) {
      expect(q.id).toBeTruthy();
      expect(q.prompt).toBeTruthy();
      expect(q.type).toBeTruthy();
      expect(typeof q.revision).toBe('number');
    }
  });

  it('numerical tolerance is applied correctly', () => {
    const numQuestion = { id: 'num-01', type: 'numerical' as const, prompt: 'What is 3+3?', answers: ['6'], tolerance: 0.5, revision: 1 };
    expect(evaluateQuestion(numQuestion, '6').status).toBe('correct');
    expect(evaluateQuestion(numQuestion, '6.4').status).toBe('correct');
    expect(evaluateQuestion(numQuestion, '7').status).toBe('incorrect');
  });

  it('invalid question returns manual-review status', () => {
    const invalid = { id: '', type: 'multiple-choice' as const, prompt: '', answers: [], revision: 1 };
    expect(evaluateQuestion(invalid, 'any').status).toBe('manual-review');
  });
});
