/*
 * 重建搜索索引：bun src/cli/reindex.ts
 */
import { rebuildSearch } from "../lib/search"

const count = await rebuildSearch()
console.log(`已索引 ${count} 条`)
process.exit(0)
