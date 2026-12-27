import { Queue, createBunRedisClient, type Job } from "bullmq"
import { RedisClient } from "bun"
import { env } from "../env"

export const connection = () => createBunRedisClient(new RedisClient(env.REDIS_URL))

export type Jobs = {
  "entry.saved": { id: number; bodyChanged: boolean }
  "comment.created":
    | { id: number; action?: undefined }
    | { id: number; action: "moderate"; version: string }
    | { id: number; action: "notify"; version: string; sent?: "broadcast" | "reply" | "owner" }
  translate: { id: number; lang: string }
  "orphan.scan": Record<string, never>
  backup: Record<string, never>
}
export type Name = keyof Jobs

export const queue = new Queue<Jobs[Name], unknown, Name>("driftlog", {
  connection: connection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 200,
    removeOnFail: 500,
  },
})

/** 按任务名收窄 job，data 随之有对应类型 */
export const isJob = <N extends Name>(
  job: Job<Jobs[Name], unknown, Name>,
  name: N,
): job is Job<Jobs[N], unknown, N> => job.name === name

export const enqueue = <N extends Name>(name: N, data: Jobs[N]) => queue.add(name, data)

const translateJobId = (id: number, lang: string) => `translate-${id}-${lang}`

/** 排一个翻译任务；同一篇同一语言排队中或翻译中的不重复，已结束的先清掉 */
export async function enqueueTranslate(id: number, lang: string) {
  const jobId = translateJobId(id, lang)
  const old = await queue.getJob(jobId)
  if (old) {
    const state = await old.getState()
    if (state === "waiting" || state === "active" || state === "delayed") return
    await old.remove()
  }
  await queue.add("translate", { id, lang }, { jobId, removeOnComplete: 50 })
}

export function enqueueCommentNotification(id: number, version: string) {
  const jobId = `comment-${id}-${version}`
  return queue.add("comment.created", { id, action: "notify", version }, { jobId })
}
