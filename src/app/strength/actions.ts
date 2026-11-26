"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { setSetting, sql } from "@/lib/db";
import { isDay, today, weekStart, addDays } from "@/lib/dates";
import { blockSessions, blockSettings, getBlock, liftBests, liftState } from "@/lib/blocks";
import {
  DEFAULT_LIFTS,
  DEFAULT_SETTINGS,
  applyRec,
  blankLift,
  buildPhases,
  nameKey,
  parseScheme,
  type Block,
  type BlockLift,
  type Family,
  type Phase,
  type Role,
} from "@/lib/block";

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(num(v) ?? d);
  return Math.min(hi, Math.max(lo, n));
};

async function saveLifts(id: number, lifts: BlockLift[]) {
  // JSONB: pass the array itself, never JSON.stringify (see CLAUDE.md).
  await sql("UPDATE blocks SET lifts = $1 WHERE id = $2", [lifts, id]);
  revalidatePath("/", "layout");
}

async function load(blockId: unknown): Promise<Block> {
  const b = await getBlock(Number(blockId));
  if (!b) redirect("/strength");
  return b;
}

async function updateLift(blockId: unknown, liftId: unknown, fn: (l: BlockLift, b: Block) => BlockLift) {
  const b = await load(blockId);
  const lifts = b.lifts.map((l) => (l.id === liftId ? fn(l, b) : l));
  await saveLifts(b.id, lifts);
  return b;
}

/* ---------- blocks ---------- */

export async function createBlock(form: FormData) {
  const name = String(form.get("name") ?? "").trim().slice(0, 80) || "Strength block";
  const start = String(form.get("start") ?? "");
  const day = isDay(start) ? start : weekStart(addDays(today(), 7));
  const weeks = clampInt(form.get("weeks"), 2, 16, 6);
  const bests = await liftBests();
  const lifts = DEFAULT_LIFTS.map((d) => {
    const l = blankLift(d.name, d.family, d.scheme, weeks);
    const h = bests[nameKey(d.name)];
    // Start from what was last logged, if anything, with a modest goal to adjust.
    if (h) {
      l.allTime1RM = Math.round(h.allTime);
      l.startE1RM = Math.round(h.recent);
      l.startMode = "history";
      l.goalE1RM = Math.round(h.recent * 1.05);
    }
    return l;
  });
  const [r] = await sql("INSERT INTO blocks (name, start_day, weeks, lifts) VALUES ($1,$2,$3,$4) RETURNING id", [name, day, weeks, lifts]);
  revalidatePath("/", "layout");
  redirect(`/strength/block/${r.id}`);
}

export async function updateBlock(form: FormData) {
  const b = await load(form.get("id"));
  const name = String(form.get("name") ?? "").trim().slice(0, 80) || b.name;
  const start = String(form.get("start") ?? "");
  const weeks = clampInt(form.get("weeks"), 2, 16, b.weeks);
  let lifts = b.lifts;
  if (weeks !== b.weeks) {
    // Rebuild phases for the new length; goal weeks past the end move to the last week.
    lifts = lifts.map((l) => {
      const goalWeek = l.goalWeek === b.weeks || l.goalWeek > weeks ? weeks : l.goalWeek;
      const next = { ...l, goalWeek };
      const start = l.phases[0]?.scheme;
      return start ? { ...next, phases: buildPhases(start, next, weeks, l.phasesOn ? Math.max(1, l.phases.length) : 1) } : next;
    });
  }
  await sql("UPDATE blocks SET name=$1, start_day=$2, weeks=$3, lifts=$4 WHERE id=$5", [
    name, isDay(start) ? start : b.startDay, weeks, lifts, b.id,
  ]);
  revalidatePath("/", "layout");
  redirect(`/strength/block/${b.id}`);
}

export async function deleteBlock(form: FormData) {
  await sql("DELETE FROM blocks WHERE id = $1", [Number(form.get("id"))]);
  revalidatePath("/", "layout");
  redirect("/strength?all=1");
}

export async function saveBlockSettings(form: FormData) {
  const bar = num(form.get("bar"));
  const plates = String(form.get("plates") ?? "")
    .split(/[\s,;]+/)
    .map(num)
    .filter((x): x is number => x != null && x > 0 && x <= 50);
  const repPct: Record<string, number> = {};
  for (const line of String(form.get("repPct") ?? "").split(/[\n,]+/)) {
    const m = line.match(/(\d{1,2})\s*[:=\s]\s*(\d{1,3}(?:\.\d+)?)/);
    if (m && Number(m[2]) > 0 && Number(m[2]) <= 100) repPct[m[1]] = Number(m[2]);
  }
  await setSetting(
    "block_settings",
    JSON.stringify({
      bar: bar && bar > 0 && bar < 100 ? bar : DEFAULT_SETTINGS.bar,
      plates: plates.length ? [...new Set(plates)].sort((a, b) => b - a) : DEFAULT_SETTINGS.plates,
      repPct: Object.keys(repPct).length ? repPct : DEFAULT_SETTINGS.repPct,
    }),
  );
  revalidatePath("/", "layout");
  const back = String(form.get("back") ?? "");
  if (back.startsWith("/strength")) redirect(back);
}

/* ---------- lifts ---------- */

export async function addLift(form: FormData) {
  const b = await load(form.get("id"));
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  if (!name) return;
  const l = blankLift(name, "straight", "5x5", b.weeks);
  const h = (await liftBests())[nameKey(name)];
  if (h) {
    l.allTime1RM = Math.round(h.allTime);
    l.startE1RM = Math.round(h.recent);
    l.startMode = "history";
  }
  await saveLifts(b.id, [...b.lifts, l]);
  redirect(`/strength/block/${b.id}/lift/${l.id}/edit`);
}

export async function removeLift(blockId: number, liftId: string) {
  const b = await load(blockId);
  await saveLifts(b.id, b.lifts.filter((l) => l.id !== liftId));
}

export async function reorderLifts(blockId: number, ids: string[]) {
  const b = await load(blockId);
  const byId = new Map(b.lifts.map((l) => [l.id, l]));
  const ordered = ids.map((id) => byId.get(id)).filter((l): l is BlockLift => !!l);
  // Anything not in the list (shouldn't happen) stays at the end.
  const rest = b.lifts.filter((l) => !ids.includes(l.id));
  await saveLifts(b.id, [...ordered, ...rest]);
}

const ROLES: Role[] = ["ascending", "top", "back-off", "straight"];
const FAMS: Family[] = ["pyramid", "straight", "topset", "power", "custom"];

/** Save the setup screen. Overrides are kept; re-plots are cleared (the plan is redone). */
export async function saveLift(blockId: number, liftId: string, raw: Partial<BlockLift>) {
  const b = await load(blockId);
  const old = b.lifts.find((l) => l.id === liftId);
  if (!old) redirect(`/strength/block/${b.id}`);
  const pos = (v: unknown) => {
    const n = num(v);
    return n != null && n > 0 && n < 1000 ? Math.round(n * 10) / 10 : null;
  };
  const phases: Phase[] = (Array.isArray(raw.phases) ? raw.phases : [])
    .slice(0, 8)
    .map((p) => ({
      weeks: (Array.isArray(p?.weeks) ? p.weeks : []).map(Number).filter((w) => Number.isInteger(w) && w >= 1 && w <= b.weeks),
      scheme: (Array.isArray(p?.scheme) ? p.scheme : [])
        .slice(0, 12)
        .map((x) => ({ reps: clampInt(x?.reps, 1, 30, 5), role: ROLES.includes(x?.role as Role) ? (x.role as Role) : "straight" })),
    }))
    .filter((p) => p.scheme.length);
  const fallback = parseScheme("5x5", "straight")!;
  const lift: BlockLift = {
    ...old,
    name: String(raw.name ?? old.name).trim().slice(0, 80) || old.name,
    allTime1RM: pos(raw.allTime1RM),
    startMode: raw.startMode === "anchors" || raw.startMode === "history" ? raw.startMode : "e1rm",
    startE1RM: pos(raw.startE1RM),
    goalE1RM: pos(raw.goalE1RM),
    goalWeek: clampInt(raw.goalWeek, 2, b.weeks, b.weeks),
    finalWeekMode: raw.finalWeekMode === "test" ? "test" : "train",
    family: FAMS.includes(raw.family as Family) ? (raw.family as Family) : "custom",
    phasesOn: !!raw.phasesOn,
    phases: phases.length ? phases : [{ weeks: Array.from({ length: b.weeks }, (_, i) => i + 1), scheme: fallback }],
    w1Anchors: Array.isArray(raw.w1Anchors) ? raw.w1Anchors.slice(0, 12).map(pos) : null,
    plates: Array.isArray(raw.plates) && raw.plates.length ? raw.plates.map(pos).filter((x): x is number => x != null && x <= 50) : null,
    knots: [],
  };
  await saveLifts(b.id, b.lifts.map((l) => (l.id === liftId ? lift : l)));
  redirect(`/strength/block/${b.id}/lift/${liftId}`);
}

export async function setOverride(blockId: number, liftId: string, week: number, slot: number, weight: number | null, reps: number | null) {
  await updateLift(blockId, liftId, (l) => {
    const key = `${Math.round(week)}:${Math.round(slot)}`;
    const overrides = { ...l.overrides };
    const w = weight != null && weight > 0 && weight < 1000 ? Math.round(weight * 100) / 100 : undefined;
    const r = reps != null && reps >= 1 && reps <= 30 ? Math.round(reps) : undefined;
    if (w == null && r == null) delete overrides[key];
    else overrides[key] = { ...(w != null ? { weight: w } : {}), ...(r != null ? { reps: r } : {}) };
    return { ...l, overrides };
  });
}

export async function acceptRec(form: FormData) {
  const b = await load(form.get("blockId"));
  const liftId = String(form.get("liftId"));
  const action = String(form.get("action")) as "advance" | "raise" | "replot" | "adjust";
  const l = b.lifts.find((x) => x.id === liftId);
  if (l) {
    // Work the suggestion out again here, so only a current one can be applied.
    const [sessions, s] = await Promise.all([blockSessions(b), blockSettings()]);
    const st = liftState(b, l, sessions[l.id] ?? [], s);
    if (st.rec && st.rec.id === form.get("recId") && st.rec.actions.some((a) => a.action === action)) {
      await saveLifts(b.id, b.lifts.map((x) => (x.id === l.id ? applyRec(l, st.rec!, action, b.weeks) : x)));
    }
  }
  redirect(`/strength/block/${b.id}/lift/${liftId}`);
}

export async function dismissRec(form: FormData) {
  const recId = String(form.get("recId") ?? "").slice(0, 80);
  const b = await updateLift(form.get("blockId"), form.get("liftId"), (l) => ({ ...l, dismissed: [...l.dismissed, recId].slice(-50) }));
  redirect(`/strength/block/${b.id}/lift/${form.get("liftId")}`);
}
