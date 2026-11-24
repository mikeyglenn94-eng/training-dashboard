import { login } from "../actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <main className="flex flex-1 flex-col justify-center px-6">
      <h1 className="text-3xl font-bold tracking-tight">Training</h1>
      <p className="mt-1 text-zinc-400">Enter your password to continue.</p>
      <form action={login} className="mt-8 space-y-3">
        <input
          type="password"
          name="password"
          autoFocus
          autoComplete="current-password"
          placeholder="Password"
          className="input"
          required
        />
        {error && <p className="text-sm text-rose-400">That password is not right.</p>}
        <button className="btn-primary w-full">Sign in</button>
      </form>
    </main>
  );
}
