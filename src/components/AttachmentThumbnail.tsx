import { useState } from "react";
import { Image } from "../icons";

export function AttachmentThumbnail({
  src,
  className,
  onError,
}: {
  src: string;
  className: string;
  onError?: () => void;
}) {
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = failedSrc === src;
  const loading = !failed && loadedSrc !== src;
  return (
    <span className="relative block size-full" aria-busy={loading}>
      {failed ? (
        <span className="absolute inset-0 grid place-items-center text-[var(--ink-muted)]">
          <Image size={24} aria-hidden="true" />
        </span>
      ) : (
        <img
          className={`${className} ${loading ? "opacity-0" : ""}`}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadedSrc(src)}
          onError={() => {
            setFailedSrc(src);
            onError?.();
          }}
        />
      )}
      {loading ? <MediaSkeleton /> : null}
    </span>
  );
}

export function MediaSkeleton() {
  return (
    <span
      data-media-skeleton=""
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[var(--selected)] motion-safe:animate-pulse"
    />
  );
}
