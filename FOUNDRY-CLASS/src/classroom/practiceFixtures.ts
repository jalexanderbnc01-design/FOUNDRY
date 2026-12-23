/**
 * Deterministic fixture questions covering all 8 engine question types.
 * Explicitly for practice only — not authoritative course material.
 * Content is ecology-themed to match Biology 101 seed course.
 */
import type { QuestionWithOptions } from '@shared-engines/QuestionPanel';
import type { Activity } from '@shared-engines/activityEngine';

export const FIXTURE_LABEL = 'Practice fixture · Not authoritative course material';

export const fixtureQuestions: QuestionWithOptions[] = [
  // 1. multiple-choice
  {
    id: 'fix-eco-01',
    type: 'multiple-choice',
    prompt: 'In an ecosystem, which group converts light energy into chemical energy?',
    answers: ['Producers'],
    options: ['Producers', 'Primary consumers', 'Decomposers', 'Apex predators'],
    hints: ['Think about the organisms that begin most food chains and make their own food.'],
    explanation:
      'Producers such as plants and algae capture light energy through photosynthesis and store it in energy-rich molecules.',
    branches: { correct: 'fix-eco-02' },
    revision: 1,
  },

  // 2. multiple-choice (branch target from fix-eco-01)
  {
    id: 'fix-eco-02',
    type: 'multiple-choice',
    prompt: 'What happens to energy as it moves up each trophic level?',
    answers: ['It decreases'],
    options: ['It decreases', 'It doubles', 'It stays the same', 'It triples'],
    hints: ['Consider how much energy a predator actually receives from eating prey.'],
    explanation:
      'Only about 10% of energy transfers to the next trophic level; the rest is lost as heat. This is why food chains are short.',
    revision: 1,
  },

  // 3. short-answer
  {
    id: 'fix-eco-03',
    type: 'short-answer',
    prompt: 'Describe one way that removing a predator from an ecosystem could affect plant populations.',
    answers: [],
    hints: ['Consider what controls the prey population and what prey eat.'],
    explanation:
      'Without predators, prey species (herbivores) can over-reproduce and consume more vegetation, reducing plant populations through overgrazing.',
    revision: 1,
  },

  // 4. multiple-choice
  {
    id: 'fix-eco-04',
    type: 'multiple-choice',
    prompt: 'Which of the following best describes biodiversity?',
    answers: ['The variety of species in an ecosystem'],
    options: [
      'The variety of species in an ecosystem',
      'The number of individual animals in an area',
      'The total mass of all living things',
      'The age of an ecosystem',
    ],
    hints: ['Think about variety — across species, genes, and ecosystems.'],
    explanation:
      'Biodiversity refers to the variety of life at all scales: species diversity, genetic diversity within species, and the diversity of ecosystems.',
    revision: 1,
  },

  // 5. multiple-selection
  {
    id: 'fix-eco-05',
    type: 'multiple-selection',
    prompt: 'Which of the following organisms are primary producers?',
    answers: ['Algae', 'Grasses'],
    options: ['Algae', 'Grasses', 'Wolves', 'Vultures'],
    hints: ['Primary producers make their own food using sunlight.'],
    explanation:
      'Algae and grasses are primary producers; they perform photosynthesis. Wolves are consumers and vultures are scavengers.',
    revision: 1,
  },

  // 6. true-false
  {
    id: 'fix-eco-06',
    type: 'true-false',
    prompt: 'All decomposers are also primary consumers.',
    answers: ['False'],
    hints: ['Decomposers break down dead organic matter. What do primary consumers eat?'],
    explanation:
      'Decomposers such as fungi and bacteria break down dead organic material and are not primary consumers, which eat plants directly.',
    revision: 1,
  },

  // 7. numerical
  {
    id: 'fix-eco-07',
    type: 'numerical',
    prompt: 'Approximately what percentage of energy transfers from one trophic level to the next?',
    answers: ['10'],
    tolerance: 2,
    hints: ['This rule is so consistent ecologists named it after the number itself.'],
    explanation:
      'The 10% rule states that roughly 10% of the energy available at one trophic level passes to the next; the rest is lost as heat through metabolic processes.',
    revision: 1,
  },

  // 8. fill-blank
  {
    id: 'fix-eco-08',
    type: 'fill-blank',
    prompt: 'The process by which plants convert light energy into chemical energy is called ___.',
    answers: ['photosynthesis'],
    hints: ['The word combines roots meaning "light" and "putting together".'],
    explanation:
      'Photosynthesis is the process plants use to convert carbon dioxide and water into glucose and oxygen using light energy.',
    revision: 1,
  },

  // 9. matching
  {
    id: 'fix-eco-09',
    type: 'matching',
    prompt: 'Match each organism to its ecological role.',
    answers: ['Grass=Producer', 'Wolf=Consumer', 'Mushroom=Decomposer'],
    hints: ['Consider what each organism eats or breaks down.'],
    explanation:
      'Grass produces organic matter via photosynthesis; wolves consume other organisms; mushrooms decompose dead organic material.',
    revision: 1,
  },

  // 10. ordering
  {
    id: 'fix-eco-10',
    type: 'ordering',
    prompt: 'Arrange these organisms in order from the base of the food chain to the apex predator.',
    answers: ['Sun', 'Grass', 'Grasshopper', 'Frog', 'Eagle'],
    hints: ['Start with the energy source and follow the flow of energy.'],
    explanation:
      'Energy flows from the Sun → Grass (producer) → Grasshopper (primary consumer) → Frog (secondary consumer) → Eagle (apex predator).',
    revision: 1,
  },
];

export function fixtureActivity(courseId: string, courseTitle: string): Activity {
  return {
    id: 'fix-activity-01',
    type: 'quiz',
    title: `${courseTitle} Practice Quiz`,
    instructions: 'Work through these ecology practice questions. Not authoritative course material.',
    questions: fixtureQuestions.filter(q => q.type !== 'ordering') as Activity['questions'],
    completion: 'all-questions',
    revision: 1,
    courseId,
  };
}
