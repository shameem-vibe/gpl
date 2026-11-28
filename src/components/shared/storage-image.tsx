import Image from "next/image";
import { isStorageImageUrl } from "@/lib/storage/urls";

/**
 * Renders an image only if it points at our Firebase Storage origin. Images are already resized in the browser at
 * upload time, so Next's optimiser is skipped (`unoptimized`), which also avoids Vercel Hobby's image quota.
 */
export function StorageImage({ src, alt, width, height, className, priority }: {
  src: string | null | undefined; alt: string; width: number; height: number; className?: string; priority?: boolean;
}) {
  if (!isStorageImageUrl(src)) return null;
  return <Image src={src} alt={alt} width={width} height={height} className={className} unoptimized priority={priority} />;
}
