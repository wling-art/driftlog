function readEnvironment() {
  const email = process.env.E2E_EMAIL?.trim()
  const password = process.env.E2E_PASSWORD
  const blog = process.env.E2E_BLOG?.trim().replace(/\/$/, "")
  const admin = process.env.E2E_ADMIN?.trim().replace(/\/$/, "")

  if (!email && !password?.trim()) {
    return { blog: blog || "http://localhost:5173", startBlog: !blog, write: null }
  }
  if (!email || !password?.trim()) {
    throw new Error("E2E_EMAIL 和 E2E_PASSWORD 必须同时设置；只读检查请同时取消两项。")
  }

  const host = ["http://localhost", "http://127.0.0.1"].find(
    (base) => admin === `${base}:5175` && blog === `${base}:5176`,
  )
  if (!host) {
    throw new Error(
      "写入测试必须显式设置隔离地址 E2E_ADMIN=http://localhost:5175 和 E2E_BLOG=http://localhost:5176，两个前端均须连接隔离 API :3901。",
    )
  }
  return {
    blog: `${host}:5176`,
    startBlog: false,
    write: { email, password, admin: `${host}:5175`, api: `${host}:3901` },
  }
}

export const e2e = readEnvironment()
