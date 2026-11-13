import { useState } from "react";
import { Image } from "../icons";

export function AttachmentThumbnail({
  src,
  className,
}: {
  src: string;
  className: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();
  if (failedSrc === src) {
    return (
      <span className="grid min-h-20 place-items-center text-[var(--ink-muted)]">
        <Image size={24} aria-hidden="true" />
      </span>
    );
  }
  return (
    <img
      className={className}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
    />
  );
}
