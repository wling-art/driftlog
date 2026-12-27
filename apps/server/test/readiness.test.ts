import { afterEach, expect, test } from "bun:test"
import { app } from "../src/app"
import { startup } from "../src/lib/readiness"

const revision = Bun.env.DRIFTLOG_REVISION || "local"

async function check(ok: boolean, worker: boolean) {
  const res = await app.handle(new Request("http://localhost/health/ready"))
  expect(res.status).toBe(ok ? 200 : 503)
  expect(await res.json()).toEqual({ ok, revision, worker })
}

afterEach(() => {
  delete startup.worker
})

test("启动未完成时存活检查仍成功，就绪检查返回 503", async () => {
  const res = await app.handle(new Request("http://localhost/health"))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ ok: true })
  await check(false, false)
})

test("停用消费者不阻止就绪", async () => {
  startup.worker = null
  await check(true, false)
})

test("启用的消费者必须就绪且持续运行，失败不暴露错误", async () => {
  let ready = false
  let running = true
  startup.worker = {
    async waitUntilReady() {
      if (!ready) throw new Error("连接失败")
    },
    isRunning: () => running,
  }
  await check(false, false)
  ready = true
  await check(true, true)
  running = false
  await check(false, false)
})
