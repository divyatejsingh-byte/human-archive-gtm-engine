"use client";

/** Last-resort screen if the page frame itself fails (it replaces the whole document, so it carries its own html and body). */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "flex", minHeight: "100vh", alignItems: "center", justifyContent: "center", margin: 0, background: "Canvas", color: "CanvasText" }}>
        <div role="alert" style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>Sortment Pulse hit a problem</h1>
          <p style={{ opacity: 0.75, fontSize: 14 }}>Nothing was lost on the server. Try again, or reload the page.</p>
          <button onClick={() => reset()} style={{ padding: "8px 16px", borderRadius: 8, border: 0, background: "CanvasText", color: "Canvas", fontSize: 14 }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
