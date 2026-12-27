import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

for (const key of ["DATABASE_URL", "REDIS_URL"]) {
  const url = process.env[key]
  if (url && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname))
    throw new Error(`测试只允许连接本机的 ${key}`)
}

// 备份测试会轮转旧存档，不能用工作区里的真实上传目录。
const dir = mkdtempSync(join(tmpdir(), "driftlog-test-"))
process.env.DATA_DIR = dir
process.env.STORAGE = "local"
process.on("exit", () => rmSync(dir, { recursive: true, force: true }))
