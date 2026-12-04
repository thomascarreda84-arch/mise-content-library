"use client";
import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    instgrm?: { Embeds: { process: () => void } };
  }
}

function loadScript(src: string, id: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded) resolve();
      else existing.addEventListener("load", () => resolve());
      return;
    }
    const s = document.createElement("script");
    s.id = id;
    s.async = true;
    s.src = src;
    s.onload = () => {
      s.dataset.loaded = "1";
      resolve();
    };
    s.onerror = () => reject(new Error("embed script blocked"));
    document.body.appendChild(s);
  });
}

/**
 * Official platform embed, rendered at display time only. MISE never reads, stores, or analyzes
 * anything inside the embed (Meta's oEmbed terms allow front-end display only). The only thing we
 * record is whether it rendered, so unavailable posts can become tombstones.
 */
export function OfficialEmbed({
  platform,
  url,
  onAvailability,
}: {
  platform: string;
  url: string;
  onAvailability?: (a: "embed_ok" | "embed_unavailable") => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        if (platform === "instagram") {
          await loadScript("https://www.instagram.com/embed.js", "ig-embed-js");
          window.instgrm?.Embeds.process();
        } else if (platform === "tiktok") {
          await loadScript("https://www.tiktok.com/embed.js", "tt-embed-js");
        }
      } catch {
        if (!cancelled) {
          setState("failed");
          onAvailability?.("embed_unavailable");
        }
        return;
      }
      // embed.js swaps the blockquote for an iframe when the post can be embedded.
      setTimeout(() => {
        if (cancelled) return;
        const ok = Boolean(ref.current?.querySelector("iframe"));
        setState(ok ? "ok" : "failed");
        onAvailability?.(ok ? "embed_ok" : "embed_unavailable");
      }, 9000);
    };
    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, url]);

  return (
    <div>
      <div ref={ref} className="flex min-h-[420px] justify-center">
        {platform === "instagram" ? (
          <blockquote className="instagram-media" data-instgrm-permalink={url} data-instgrm-version="14" style={{ width: "100%", maxWidth: 540, margin: 0 }}>
            <a href={url} target="_blank" rel="noreferrer">View this post on Instagram</a>
          </blockquote>
        ) : platform === "tiktok" ? (
          <blockquote className="tiktok-embed" cite={url} data-video-id={url.split("/").pop()} style={{ maxWidth: 605, minWidth: 325 }}>
            <section><a href={url} target="_blank" rel="noreferrer">View on TikTok</a></section>
          </blockquote>
        ) : null}
      </div>
      {state === "failed" && (
        <p className="mt-2 text-center text-xs text-muted">
          The embed didn&apos;t load. The post may be private, deleted, have embeds turned off, or an ad-blocker is blocking Instagram.{" "}
          <a href={url} target="_blank" rel="noreferrer" className="underline">Open on {platform}</a>
        </p>
      )}
    </div>
  );
}
