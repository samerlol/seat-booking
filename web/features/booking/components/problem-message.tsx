import { explain, type Problem } from '../../../shared/problems.ts';
import type { Language } from '../../../shared/time.ts';
import { useNow } from '../hooks/use-now.ts';

/** An error message. After a 429 it counts down and disappears when the user may try again. */
export function ProblemMessage({ language, problem, since }: { language: Language; problem: Problem; since: number }) {
  const now = useNow();
  let shown = problem;
  if (problem.waitSeconds) {
    const waitSeconds = Math.ceil(problem.waitSeconds - (now - since) / 1000);
    if (waitSeconds <= 0) return null;
    shown = { ...problem, waitSeconds };
  }
  return (
    <p role="alert" className="problem">
      {explain(language, shown)}
    </p>
  );
}
