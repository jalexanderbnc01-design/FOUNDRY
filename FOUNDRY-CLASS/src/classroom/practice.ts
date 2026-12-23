export const practiceQuestion = {
  prompt: 'In an ecosystem, which group converts light energy into chemical energy?',
  options: ['Producers', 'Primary consumers', 'Decomposers', 'Apex predators'],
  correctAnswer: 'Producers',
  hint: 'Think about the organisms that begin most food chains and make their own food.',
  explanation: 'Producers such as plants and algae capture light energy through photosynthesis and store it in energy-rich molecules.',
  recommendation: 'Review “Energy flow and trophic levels,” then try tracing one food chain from producer to top consumer.',
};

export function checkMultipleChoice(answer: string) {
  const correct = answer === practiceQuestion.correctAnswer;
  return {
    correct,
    message: correct ? 'Exactly right — producers start the energy flow.' : `Not quite. ${practiceQuestion.explanation}`,
  };
}

export function checkWrittenAnswer(answer: string) {
  const normalized = answer.trim().toLowerCase();
  if (!normalized) return { correct: false, message: 'Write a short response before checking your answer.' };
  const hasEnergyIdea = ['energy', 'photosynthesis', 'food', 'nutrient'].some(term => normalized.includes(term));
  return {
    correct: hasEnergyIdea,
    message: hasEnergyIdea
      ? 'Good thinking — you connected the organism to its role in the ecosystem.'
      : 'Your response is saved for this practice session. Try adding how energy or nutrients move through the ecosystem.',
  };
}
