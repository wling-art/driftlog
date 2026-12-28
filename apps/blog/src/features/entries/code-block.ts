import { toast } from "sonner"

export async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(`${label}复制好了`)
  } catch {
    toast("没复制上，手动选一下吧")
  }
}

// 未指定语言的围栏没有 Shiki 行节点，Markdown 还会在末尾补一个换行。
function splitPlainText(code: HTMLElement) {
  const lines = code.textContent.replace(/\n$/, "").split("\n")
  const fragment = document.createDocumentFragment()
  for (const [i, text] of lines.entries()) {
    const line = document.createElement("span")
    line.className = "line"
    line.textContent = text
    if (i) fragment.append("\n")
    fragment.append(line)
  }
  code.replaceChildren(fragment)
}

export function isExcalidraw(node: HTMLElement) {
  return (node.dataset.src ?? node.textContent).trimStart().startsWith('{"type":"excalidraw')
}

export function prepareCodeBlocks(root: HTMLElement) {
  let index = 0
  for (const code of root.querySelectorAll<HTMLElement>("pre > code")) {
    const pre = code.parentElement
    if (!pre || pre.matches(".mermaid, .excalidraw")) continue
    if (pre.matches(".shiki") && isExcalidraw(code)) {
      pre.classList.add("excalidraw")
      continue
    }
    index++
    if (pre.querySelector(":scope > .code-bar")) continue
    if (!code.childElementCount) splitPlainText(code)

    const bar = document.createElement("span")
    bar.className = "code-bar"
    const count = code.firstElementChild?.classList.contains("line") ? code.childElementCount : 0
    if (count) {
      pre.style.setProperty("--line-digits", String(count).length + "ch")
      const size = document.createElement("span")
      size.textContent = `${count} 行`
      bar.append(size)
    }
    const copy = document.createElement("button")
    copy.type = "button"
    copy.textContent = "复制"
    copy.setAttribute("aria-label", `复制第 ${index} 段代码`)
    copy.onclick = () => void copyText(code.textContent, "代码")
    bar.append(copy)
    pre.tabIndex = 0
    pre.prepend(bar)
  }
}
