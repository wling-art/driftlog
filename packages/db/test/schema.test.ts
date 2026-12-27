import { expect, expectTypeOf, test } from "bun:test"
import * as schema from "@driftlog/schema"
import { commentStatus, entryType, linkState, linkType, type AiSettings } from "../src/schema"

test("数据库枚举与接口的取值和顺序一致", () => {
  expect(schema.entryType.options).toEqual(entryType.enumValues)
  expect(schema.commentStatus.options).toEqual(commentStatus.enumValues)
  expect(schema.linkType.options).toEqual(linkType.enumValues)
  expect(schema.linkState.options).toEqual(linkState.enumValues)
})

test("AI 供应商的 apiKey 提交时可省略，入库时必填", () => {
  type Input = schema.AiSettingsInput["providers"][number]
  type Stored = AiSettings["providers"][number]
  expectTypeOf<Input["apiKey"]>().toEqualTypeOf<string | undefined>()
  expectTypeOf<Stored["apiKey"]>().toEqualTypeOf<string>()
})
