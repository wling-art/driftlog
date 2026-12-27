import { createFileRoute } from "@tanstack/react-router"
import { TranslationsPage } from "@/features/translations/translations-page"

export const Route = createFileRoute("/_app/translations")({ component: TranslationsPage })
