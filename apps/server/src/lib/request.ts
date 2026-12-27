export const clientIp = (
  request: Request,
  server: { requestIP(r: Request): { address: string } | null } | null,
) =>
  request.headers.get("cf-connecting-ip") ??
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
  server?.requestIP(request)?.address ??
  "unknown"
