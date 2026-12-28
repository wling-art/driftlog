import type { Meta, StoryObj } from "@storybook/react-vite"
import { http, HttpResponse } from "msw"
import { Hero } from "@/components/hero"
import { site } from "@/lib/site"

const info = {
  title: "Driftlog",
  description: "这里有杯热咖啡呢~",
  owner: {
    name: "wling",
    introduce: "wling｜写代码，也写手记｜欢迎来聊聊",
    avatar: null,
    socials: { github: "wling-art", email: "hello@example.com" },
  },
  keywords: [],
  oauth: [],
  likes: 38,
}

const meta = {
  title: "Boring/个人名片",
  component: Hero,
  args: { info, say: { text: "今天的海面好像一块坏掉的显示器。", author: null, source: null } },
  beforeEach: ({ msw }) =>
    msw.use(
      http.get(`${site.api}/site/like`, () => HttpResponse.json({ liked: false })),
      http.post(`${site.api}/site/like`, () => HttpResponse.json({ likes: info.likes + 1, counted: true })),
    ),
} satisfies Meta<typeof Hero>
export default meta
type Story = StoryObj<typeof meta>

export const 日夜港湾: Story = {}

export const 等候发车: Story = {
  args: { pending: true, say: null },
}

export const 窄窗口: Story = {
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 366 }}>
        <Story />
      </div>
    ),
  ],
  args: { say: null },
}
