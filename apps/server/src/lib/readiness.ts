import type { Worker } from "bullmq"
import { sql } from "drizzle-orm"
import { db } from "./db"
import { redis } from "./redis"

const revision = Bun.env.DRIFTLOG_REVISION || "local"

// 仅在启动流程结束后赋值，null 表示明确停用消费者。
export const startup: { worker?: Pick<Worker, "waitUntilReady" | "isRunning"> | null } = {}

export async function readiness() {
  const { worker } = startup
  const unavailable = { ok: false, revision, worker: false }
  if (worker === undefined) return unavailable

  try {
    const result = await Promise.race([
      Promise.all([db.execute(sql`select 1`), redis.ping(), worker?.waitUntilReady()]),
      Bun.sleep(2000).then(() => null),
    ])
    if (!result || result[1] !== "PONG" || (worker && !worker.isRunning())) return unavailable
    return { ok: true, revision, worker: worker !== null }
  } catch {
    return unavailable
  }
}
