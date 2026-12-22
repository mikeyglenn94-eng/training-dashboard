import Link from "@/components/AppLink";
import { signup } from "../actions";

export const metadata = { title: "Make an account" };

const ERRORS: Record<string, string> = {
  code: "That invite code isn't right. Ask the person who invited you for the latest one.",
  details: "Add your name and a real email address.",
  password: "Use a password of at least 8 characters.",
  taken: "There's already an account with that email. Sign in instead.",
};

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const error = ERRORS[one(sp.error)];
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-6 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Make an account</h1>
      <p className="mt-1 text-zinc-400">Your own training plan, logbook and trends. Strava and WHOOP are optional: you can connect them later in Settings.</p>
      <form action={signup} className="mt-8 space-y-3">
        <input name="name" autoComplete="given-name" placeholder="First name" defaultValue={one(sp.name)} className="input" required maxLength={60} />
        <input type="email" name="email" autoComplete="email" placeholder="Email" defaultValue={one(sp.email)} className="input" required />
        <input type="password" name="password" autoComplete="new-password" placeholder="Password (8+ characters)" minLength={8} className="input" required />
        <input name="code" autoComplete="off" autoCapitalize="characters" placeholder="Invite code" className="input uppercase" required />
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <button className="btn-primary w-full">Make my account</button>
      </form>
      <p className="mt-6 text-center text-sm text-zinc-400">
        Already have one?{" "}
        <Link href="/login" className="text-lime-400 underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
