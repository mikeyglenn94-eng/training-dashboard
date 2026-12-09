import { redirect } from "next/navigation";

/** Progress is now part of Trends. */
export default async function Progress({ searchParams }: PageProps<"/progress">) {
  const { lift } = await searchParams;
  redirect(lift ? `/trends?m=strength&lift=${encodeURIComponent(String(lift))}` : "/trends");
}
