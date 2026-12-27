import { expect, test } from "bun:test"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { backupDir, createBackup } from "../src/lib/backup"
import { filesDir } from "../src/lib/storage"

// 见 CLAUDE.md 的 Bun.Archive 一条
test("备份包里的文件不是空的", async () => {
  const key = `zz/test-${Date.now()}.txt`
  await Bun.write(join(filesDir, key), "hello", { createPath: true })
  let archive: string | undefined
  try {
    archive = join(backupDir, await createBackup())
    const files = await new Bun.Archive(await Bun.file(archive).bytes()).files()
    expect(await files.get(`files/${key}`)?.text()).toBe("hello")
    expect(files.get("db.dump")?.size).toBeGreaterThan(0)
  } finally {
    await Promise.all([rm(join(filesDir, key)), archive && rm(archive)])
  }
})
