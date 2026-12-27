import { afterEach, beforeEach } from "bun:test"

export function mockApi(handle: (url: URL) => Response) {
  const original = globalThis.fetch
  beforeEach(() => {
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0]) =>
        handle(new URL(input instanceof Request ? input.url : String(input))),
      { preconnect: original.preconnect },
    )
  })
  afterEach(() => {
    globalThis.fetch = original
  })
}
