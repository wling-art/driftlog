import { expect, test } from "bun:test"
import { Glob } from "bun"
import { dirname, join } from "node:path"

const root = join(import.meta.dir, "../../..")

/** 每个包能 import 的工作区包，外部依赖不限 */
const allowed: Record<string, string[]> = {
  "packages/schema": [],
  "packages/db": ["@driftlog/schema"],
  "packages/markdown": ["@driftlog/schema"],
  "packages/client": ["@driftlog/schema", "@driftlog/server"],
  "apps/server": ["@driftlog/db", "@driftlog/markdown", "@driftlog/schema"],
  "apps/blog": ["@driftlog/client"],
  "apps/admin": ["@driftlog/client", "@driftlog/markdown"],
}

const ts = new Bun.Transpiler({ loader: "ts" })
const tsx = new Bun.Transpiler({ loader: "tsx" })

function forbidden(pkg: string, file: string, source: string) {
  const scanner = file.endsWith(".tsx") ? tsx : ts
  // scanImports 会跳过纯类型声明，检查依赖方向时去掉首个 type，判断运行时依赖仍用原文。
  const withTypes = source
    .replace(/\b(import|export)\s+type(?=\s*[{*]|\s+\w+\s+from\b)/g, "$1")
    .replace(/\b(import|export)\s*\{\s*type\s+(?!as\b)/g, "$1 { ")
  const runtime = scanner.scanImports(source)
  const imports = withTypes === source ? runtime : scanner.scanImports(withTypes)
  const paths = new Set(imports.map((i) => i.path))
  return [...paths].filter((path) => {
    const spec = path.replace(/[?#].*$/, "")
    if (spec.startsWith("@driftlog/")) {
      const name = spec.split("/", 2).join("/")
      if (!allowed[pkg]?.includes(name)) return true
      return pkg === "packages/client" && name === "@driftlog/server" && runtime.some((i) => i.path === path)
    }
    if (!spec.startsWith(".") && !spec.startsWith("@/")) return false
    const target = spec.startsWith("@/") ? join("src", spec.slice(2)) : join(dirname(file), spec)
    if (target === ".." || target.startsWith("../")) return true
    return /^src\/(?:components|features)\//.test(file) && /^src\/routes(?:\/|$)/.test(target)
  })
}

test("工作区按包名和依赖方向导入，组件不能引用路由", async () => {
  const bad: string[] = []
  for (const pkg of Object.keys(allowed)) {
    const cwd = join(root, pkg)
    for await (const file of new Glob("src/**/*.{ts,tsx}").scan({ cwd })) {
      const source = await Bun.file(join(cwd, file)).text()
      for (const path of forbidden(pkg, file, source)) bad.push(`${pkg}/${file} → ${path}`)
    }
  }
  expect(bad).toEqual([])
})

test("子路径和纯类型引用也受依赖方向约束，不能用相对路径绕过包入口", () => {
  const source = `
    // import "@driftlog/server"
    /* export type { User } from "@driftlog/schema" */
    import "@driftlog/client"
    import "@driftlog/db"
    export type { Post } from "@driftlog/schema/post"
    import { type App } from "@driftlog/server/app"
    await import("@driftlog/markdown/render")
    import "../../../packages/client/src"
  `
  expect(forbidden("apps/blog", "src/index.ts", source)).toEqual([
    "@driftlog/db",
    "@driftlog/schema/post",
    "@driftlog/server/app",
    "@driftlog/markdown/render",
    "../../../packages/client/src",
  ])
  expect(forbidden("apps/admin", "src/index.ts", 'import "@driftlog/markdown/render"')).toEqual([])
})

test("client 只能用类型引用 server，不能混入运行时依赖", () => {
  const types = `import type { App } from "@driftlog/server"`
  expect(forbidden("packages/client", "src/index.ts", types)).toEqual([])
  const source = `${types}
    export { type App, app } from "@driftlog/server"
    await import("@driftlog/server/app")
  `
  expect(forbidden("packages/client", "src/index.ts", source)).toEqual([
    "@driftlog/server",
    "@driftlog/server/app",
  ])
})

test("组件不能通过别名或相对路径反向依赖路由", () => {
  const source = `
    import { PageHeader } from "@/components/page-header"
    import { Route } from "@/routes/_app"
    export { Item } from "../../routes/items"
  `
  for (const file of ["src/features/editor/page.tsx", "src/components/ui/list.tsx"])
    expect(forbidden("apps/admin", file, source)).toEqual(["@/routes/_app", "../../routes/items"])
})
