"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBox, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";

function nextPath() {
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/play";
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { login, register } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") await login(username, password);
      else await register(username, email, password);
      router.push(nextPath());
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const q = typeof window !== "undefined" ? window.location.search : "";

  return (
    <div className="mx-auto max-w-sm py-8">
      <form onSubmit={submit} className="card fade-up space-y-4 p-6">
        <h1 className="text-2xl font-extrabold">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <label className="block text-sm font-semibold">
          {mode === "login" ? "Username or email" : "Username"}
          <input className="input mt-1" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={mode === "register" ? 3 : 1} maxLength={mode === "register" ? 20 : 200} />
        </label>
        {mode === "register" && (
          <label className="block text-sm font-semibold">
            Email
            <input className="input mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
        )}
        <label className="block text-sm font-semibold">
          Password
          <input className="input mt-1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 8 : 1} />
          {mode === "register" && <span className="mt-1 block text-xs font-normal text-muted">At least 8 characters.</span>}
        </label>
        {error && <ErrorBox>{error}</ErrorBox>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy && <Spinner />} {mode === "login" ? "Log in" : "Sign up"}
        </button>
        <p className="text-center text-sm text-muted">
          {mode === "login" ? (
            <>New here? <Link href={`/register${q}`} className="font-bold text-accent">Create an account</Link></>
          ) : (
            <>Already registered? <Link href={`/login${q}`} className="font-bold text-accent">Log in</Link></>
          )}
        </p>
      </form>
    </div>
  );
}
