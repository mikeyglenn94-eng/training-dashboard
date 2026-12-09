import { redirect } from "next/navigation";

/** The Recovery page is now part of Trends. */
export default function Recovery() {
  redirect("/trends?m=recovery");
}
