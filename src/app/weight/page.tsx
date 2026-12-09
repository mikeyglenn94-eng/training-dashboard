import { redirect } from "next/navigation";

/** Weight is now part of Trends. */
export default async function Weight({ searchParams }: PageProps<"/weight">) {
  const { range } = await searchParams;
  redirect(`/trends?m=weight${range ? `&range=${encodeURIComponent(String(range))}` : ""}`);
}
