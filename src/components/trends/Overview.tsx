import Goals from "@/components/progress/Goals";
import Review from "@/components/progress/Review";
import { coachReady } from "@/lib/coach";
import { getGoals, getReview } from "@/lib/insights";

/** Your goals and the Coach's 4-week review. */
export default async function Overview() {
  const [goals, review] = await Promise.all([getGoals(), getReview()]);
  const stale = !!review && JSON.stringify(review.goals) !== JSON.stringify(goals);
  return (
    <>
      <Goals goals={goals} />
      <Review initial={review?.text ?? null} at={review?.at ?? null} stale={stale} ready={coachReady()} />
    </>
  );
}
