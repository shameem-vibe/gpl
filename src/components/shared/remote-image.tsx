"use client";
import Image from "next/image";
import { useState } from "react";
import { isSafeImageUrl } from "@/lib/validation/image-url";

/**
 * Shows an image from a link someone typed in. Defence in depth, even though links are validated when they are saved:
 *  - only https links that pass the shared rules are ever rendered,
 *  - `referrerPolicy="no-referrer"` so the image host learns nothing about which page or admin screen is open,
 *  - lazy loading, and a fallback (initials, a placeholder) if the link is dead or is not an image.
 * `unoptimized`: Vercel's image optimiser would fetch arbitrary third-party URLs on our behalf and has a quota.
 */
export function RemoteImage({ src, alt, width, height, className, priority, fallback = null }: {
  src: string | null | undefined; alt: string; width: number; height: number; className?: string; priority?: boolean; fallback?: React.ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!isSafeImageUrl(src) || failed === src) return <>{fallback}</>;
  return (
    <Image src={src} alt={alt} width={width} height={height} className={className} priority={priority} unoptimized referrerPolicy="no-referrer" onError={() => setFailed(src)} />
  );
}
