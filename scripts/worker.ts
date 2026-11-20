// Self-hosted worker: drains today's batch (up to the daily cap) in time-boxed rounds.
//   npm run worker
import { runBatch } from "../lib/queue";

async function main() {
  for (let round = 1; ; round++) {
    const r = await runBatch();
    console.log(`round ${round}: claimed ${r.job.claimed}/${r.job.dailyLimit}, processed ${r.job.processed}, failed ${r.job.failed}, still queued ${r.queued}`);
    if (r.job.status === "completed") break;
    if (!r.timeBoxed) await new Promise((res) => setTimeout(res, 60_000)); // only retry-gated items remain; wait for backoff
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
