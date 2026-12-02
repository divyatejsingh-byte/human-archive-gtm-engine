"use client";

/** Shown instead of a blank page when something on a screen fails to draw. The rest of the app keeps working; "Try again" redraws just this screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-6">
      <div role="alert" className="max-w-md rounded-2xl border bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-slate-900">This screen hit a problem</h1>
        <p className="mt-2 text-sm text-slate-600">
          Nothing was lost on the server. If you were signed out, sign in again; otherwise press Try again.
          {error.digest ? <span className="mt-2 block text-xs text-slate-400">Reference: {error.digest}</span> : null}
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <button onClick={() => reset()} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Try again</button>
          <a href="/login" className="rounded-lg border px-4 py-2 text-sm text-slate-700">Sign in</a>
        </div>
      </div>
    </main>
  );
}
