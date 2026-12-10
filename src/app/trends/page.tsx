import Shell from "@/components/Shell";
import MetricPicker from "@/components/trends/MetricPicker";
import Overview from "@/components/trends/Overview";
import CompareView from "@/components/trends/CompareView";
import RunningView from "@/components/trends/RunningView";
import StrengthView from "@/components/trends/StrengthView";
import WeightView from "@/components/trends/WeightView";
import WhoopTrend from "@/components/trends/WhoopTrend";
import type { HelpKey } from "@/components/Help";
import { METRICS, type MetricId } from "@/lib/trends";

export const metadata = { title: "Trends" };

const HELP: Record<MetricId, HelpKey> = {
  overview: "progress",
  compare: "compare",
  running: "running",
  strength: "strength",
  weight: "weight",
  recovery: "recovery",
  strain: "recovery",
  sleep: "recovery",
  calories: "recovery",
};

/** One tab for every trend: pick Goals & review, Running, Strength, Weight, Recovery, Strain or Sleep. */
export default async function Trends({ searchParams }: PageProps<"/trends">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const metric = (METRICS.find((m) => m.id === one(sp.m))?.id ?? "overview") as MetricId;
  const back = Math.max(0, Math.min(60, Number(one(sp.back)) || 0));

  return (
    <Shell help={HELP[metric]} title="Trends">
      <MetricPicker value={metric} />
      {metric === "overview" && <Overview />}
      {metric === "compare" && <CompareView range={one(sp.range)} />}
      {metric === "running" && <RunningView />}
      {metric === "strength" && <StrengthView lift={one(sp.lift)} />}
      {metric === "weight" && <WeightView range={one(sp.range)} />}
      {(metric === "recovery" || metric === "strain" || metric === "sleep" || metric === "calories") && <WhoopTrend metric={metric} period={one(sp.p)} back={back} />}
    </Shell>
  );
}
