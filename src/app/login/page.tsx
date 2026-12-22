import Link from "@/components/AppLink";
import { login } from "../actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, email } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-6">
      <h1 className="text-3xl font-bold tracking-tight">Training</h1>
      <p className="mt-1 text-zinc-400">Sign in with your email and password.</p>
      <form action={login} className="mt-8 space-y-3">
        <input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="Email"
          defaultValue={typeof email === "string" ? email : ""}
          autoFocus={!email}
          className="input"
          required
        />
        <input type="password" name="password" autoFocus={!!email} autoComplete="current-password" placeholder="Password" className="input" required />
        {error && <p className="text-sm text-rose-400">That email and password don&apos;t match.</p>}
        <button className="btn-primary w-full">Sign in</button>
      </form>
      <p className="mt-6 text-center text-sm text-zinc-400">
        New here?{" "}
        <Link href="/signup" className="text-lime-400 underline">
          Make an account
        </Link>{" "}
        (you&apos;ll need an invite code).
      </p>
    </main>
  );
}
