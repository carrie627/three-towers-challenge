import { clampDiskCount } from "./engine";

export const SHARE_TITLE = "Three Towers Challenge";
export const SHARE_TEXT =
  "I just played Three Towers Challenge! Give it a try and see how you do.";

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/** Game URL (origin + path) with the difficulty preserved as `?disks=n`. */
export function buildShareUrl(diskCount: number): string {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("disks", String(clampDiskCount(diskCount)));
  return url.toString();
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied or insecure context — fall through to the legacy path.
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Web Share API where available, clipboard otherwise. Must be called directly
 * from a user gesture (click) so browsers allow either path.
 */
export async function shareGame(diskCount: number): Promise<ShareResult> {
  const url = buildShareUrl(diskCount);
  const data: ShareData = { title: SHARE_TITLE, text: SHARE_TEXT, url };

  if (typeof navigator.share === "function") {
    try {
      if (!navigator.canShare || navigator.canShare(data)) {
        await navigator.share(data);
        return "shared";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Any other failure: fall back to copying the link.
    }
  }
  return (await copyText(url)) ? "copied" : "failed";
}
