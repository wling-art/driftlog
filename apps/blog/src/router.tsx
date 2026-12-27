import { createRouter } from "@tanstack/react-router"
import { QueryClient } from "@tanstack/react-query"
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query"
import { routeTree } from "./routeTree.gen"
import { NotFound, PendingPage } from "./components/site"
import { isNotFound } from "./lib/api"

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, retry: (n, error) => n < 1 && !isNotFound(error) } },
  })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // 换页时把桌面区域滚回顶部
    scrollToTopSelectors: [".desktop-area"],
    defaultPreload: "intent",
    defaultPendingComponent: PendingPage,
    defaultPendingMs: 100,
    defaultPendingMinMs: 0,
    defaultNotFoundComponent: NotFound,
  })
  setupRouterSsrQueryIntegration({ router, queryClient })
  return router
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    pageTitle?: string
  }
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
