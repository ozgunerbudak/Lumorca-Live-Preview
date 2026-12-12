import { messages } from "./i18n";
export function visualCopy(message: unknown, nonce: string) {
  if (!message || typeof message !== "object") return;
  const {
    action,
    nonce: supplied,
    requestId,
    markdown,
  } = message as Record<string, unknown>;
  if (
    action !== "copyVisualRequest" ||
    supplied !== nonce ||
    typeof requestId !== "number" ||
    !Number.isSafeInteger(requestId) ||
    requestId < 1 ||
    typeof markdown !== "string" ||
    markdown.length > 40000 ||
    !Object.values(messages).some((catalog) =>
      markdown.startsWith(`# ${catalog["Development task"]}\n`),
    ) ||
    markdown.includes("\0")
  )
    return;
  return { requestId, markdown };
}

export async function copyVisualRequest(
  write: (text: string) => Thenable<void>,
  markdown: string,
): Promise<boolean> {
  try {
    await write(markdown);
    return true;
  } catch {
    return false;
  }
}
