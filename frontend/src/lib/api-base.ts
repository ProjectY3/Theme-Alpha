export function resolveApiBaseUrl(
  value = process.env.NEXT_PUBLIC_API_URL,
): string {
  const normalized =
    typeof value === "string"
      ? value.trim().replace(/\/+$/, "")
      : "";

  if (!normalized) {
    throw new Error("NEXT_PUBLIC_API_URL is required");
  }

  return normalized;
}
