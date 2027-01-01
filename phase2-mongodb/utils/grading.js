// Module Owner: Kadiyala Sama Kruthika
// Server-side auto-grading from frozen quiz version answer keys and on-time answers only.

const roundTwo = (value) => Math.round(value * 100) / 100;

const gradeAttempt = (versionQuestions, savedAnswers, deadlineIso, passingPercentage) => {
  const deadlineMs = new Date(deadlineIso).getTime();
  const answerMap = new Map();

  for (const answer of savedAnswers) {
    const savedAtMs = new Date(answer.savedAt).getTime();
    if (savedAtMs <= deadlineMs) {
      answerMap.set(String(answer.versionQuestionId), answer.selectedOption);
    }
  }

  let earnedMarks = 0;
  let totalMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  const breakdown = [];

  for (const question of versionQuestions) {
    const maxMarks = Number(question.marks);
    totalMarks += maxMarks;

    const selectedOption = answerMap.has(String(question.id))
      ? answerMap.get(String(question.id))
      : null;

    let isCorrect = false;
    let marksAwarded = 0;

    if (selectedOption === null) {
      unansweredCount += 1;
    } else if (selectedOption === question.correctOption) {
      isCorrect = true;
      marksAwarded = maxMarks;
      earnedMarks += maxMarks;
      correctCount += 1;
    } else {
      incorrectCount += 1;
    }

    breakdown.push({
      versionQuestionId: String(question.id),
      originalQuestionId: question.originalQuestionId ? String(question.originalQuestionId) : null,
      questionText: question.text,
      selectedOption,
      correctOption: question.correctOption,
      isCorrect,
      marksAwarded: roundTwo(marksAwarded),
      maxMarks: roundTwo(maxMarks),
    });
  }

  earnedMarks = roundTwo(earnedMarks);
  totalMarks = roundTwo(totalMarks);
  const percentage = totalMarks > 0 ? roundTwo((earnedMarks / totalMarks) * 100) : 0;
  const passed = percentage >= Number(passingPercentage);

  return {
    earnedMarks,
    totalMarks,
    percentage,
    passingPercentage: Number(passingPercentage),
    passed,
    correctCount,
    incorrectCount,
    unansweredCount,
    breakdown,
  };
};

module.exports = {
  gradeAttempt,
  roundTwo,
};
