import { Worker } from "bullmq"
import { log } from "../lib/log"
import { runJob } from "./handlers"
import { connection, queue, type Jobs, type Name } from "./queue"

export async function startWorker() {
  const worker = new Worker<Jobs[Name], unknown, Name>("driftlog", runJob, {
    connection: connection(),
    concurrency: 4,
  })
  worker.on("failed", (job, err) => log.error({ job: job?.name, id: job?.id, err }, "job failed"))
  await queue.upsertJobScheduler("orphan.scan", { pattern: "0 3 * * *" }, { name: "orphan.scan", data: {} })
  await queue.upsertJobScheduler("backup", { pattern: "0 4 * * *" }, { name: "backup", data: {} })
  log.info("worker ready")
  return worker
}
