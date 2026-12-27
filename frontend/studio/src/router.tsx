import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import {
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  lazyRouteComponent,
  notFound,
  Outlet,
  redirect,
} from "@tanstack/react-router"
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools"
import { z } from "zod"
import { UsersService } from "@/client"
import ErrorComponent from "@/components/Common/ErrorComponent"
import NotFound from "@/components/Common/NotFound"
import { isLoggedIn } from "@/lib/auth"
import { draftSearchSchema } from "@/lib/noteNavigation"

const root = createRootRoute({
  component: () => (
    <>
      <HeadContent />
      <Outlet />
      {import.meta.env.DEV && import.meta.env.VITE_DEVTOOLS === "true" && (
        <>
          <TanStackRouterDevtools position="bottom-right" />
          <ReactQueryDevtools initialIsOpen={false} />
        </>
      )}
    </>
  ),
  notFoundComponent: () => <NotFound />,
  errorComponent: () => <ErrorComponent />,
})

function guestOnly() {
  if (isLoggedIn()) throw redirect({ to: "/" })
}

function pageTitle(title: string) {
  return () => ({ meta: [{ title }] })
}

const login = createRoute({
  getParentRoute: () => root,
  path: "login",
  beforeLoad: guestOnly,
  head: pageTitle("登录 · 灵脑"),
  component: lazyRouteComponent(() => import("./pages/LoginPage")),
})
const recover = createRoute({
  getParentRoute: () => root,
  path: "recover-password",
  beforeLoad: guestOnly,
  head: pageTitle("找回密码 · 灵脑"),
  component: lazyRouteComponent(() => import("./pages/RecoverPasswordPage")),
})
const reset = createRoute({
  getParentRoute: () => root,
  path: "reset-password",
  validateSearch: z.object({ token: z.string().catch("") }),
  beforeLoad: ({ search }) => {
    guestOnly()
    if (!search.token) throw redirect({ to: "/login" })
  },
  head: pageTitle("重置密码 · 灵脑"),
  component: lazyRouteComponent(() => import("./pages/ResetPasswordPage")),
})

const workspace = createRoute({
  getParentRoute: () => root,
  id: "_layout",
  beforeLoad: () => {
    if (!isLoggedIn()) throw redirect({ to: "/login" })
  },
  component: lazyRouteComponent(() => import("./layouts/StudioLayout")),
})

const noteError = lazyRouteComponent(
  () => import("@/components/editor/LazyNoteEditor"),
  "NoteLoadError",
)
const draft = createRoute({
  getParentRoute: () => workspace,
  path: "/",
  validateSearch: (search) => draftSearchSchema.parse(search),
  component: lazyRouteComponent(() => import("./pages/NewNotePage")),
  errorComponent: noteError,
})
const note = createRoute({
  getParentRoute: () => workspace,
  path: "n/$noteId",
  beforeLoad: ({ params }) => {
    if (!z.uuid().safeParse(params.noteId).success) throw notFound()
  },
  component: lazyRouteComponent(() => import("./pages/NotePage")),
  errorComponent: noteError,
})
const folder = createRoute({
  getParentRoute: () => workspace,
  path: "f/$folderId",
  component: lazyRouteComponent(() => import("./pages/FolderPage")),
})
const recordsSearch = z.object({
  unassigned: z.boolean().optional().catch(undefined),
})
const records = createRoute({
  getParentRoute: () => workspace,
  path: "records",
  validateSearch: (search) => recordsSearch.parse(search),
  component: lazyRouteComponent(() => import("./pages/RecordsPage")),
})
const trash = createRoute({
  getParentRoute: () => workspace,
  path: "trash",
  component: lazyRouteComponent(() => import("./pages/TrashPage")),
})
const threads = createRoute({
  getParentRoute: () => workspace,
  path: "threads",
  component: lazyRouteComponent(() => import("./pages/ThreadsPage")),
})
const settings = createRoute({
  getParentRoute: () => workspace,
  path: "settings",
  head: pageTitle("Settings - FastAPI Template"),
  component: lazyRouteComponent(() => import("./pages/SettingsPage")),
})
const items = createRoute({
  getParentRoute: () => workspace,
  path: "items",
  head: pageTitle("Items - FastAPI Template"),
  component: lazyRouteComponent(() => import("./pages/ItemsPage")),
})
const admin = createRoute({
  getParentRoute: () => workspace,
  path: "admin",
  beforeLoad: async () => {
    const { data: user } = await UsersService.readUserMe()
    if (!user.is_superuser) throw redirect({ to: "/" })
  },
  head: pageTitle("Admin - FastAPI Template"),
  component: lazyRouteComponent(() => import("./pages/AdminPage")),
})

const routeTree = root.addChildren([
  login,
  recover,
  reset,
  workspace.addChildren([
    draft,
    note,
    folder,
    records,
    trash,
    threads,
    settings,
    items,
    admin,
  ]),
])

export const router = createRouter({ routeTree })
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}
