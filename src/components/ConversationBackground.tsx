import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConversationWallpaper } from "../messenger-theme";

type Wallpaper = ConversationWallpaper | null;
type Layer = { id: number; wallpaper: Wallpaper };

function sameWallpaper(a: Wallpaper, b: Wallpaper) {
  return a?.image === b?.image && a?.gradient === b?.gradient && a?.custom === b?.custom;
}

export function ConversationBackground({ wallpaper }: { wallpaper: Wallpaper | undefined }) {
  const decoded = useRef(new Map<string, Promise<HTMLImageElement>>());
  const incoming = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<{ current: Layer; previous?: Layer }>({
    current: { id: 0, wallpaper: null },
  });
  const image = wallpaper?.image;
  const gradient = wallpaper?.gradient;
  const custom = wallpaper?.custom;
  const pending = wallpaper === undefined;

  useEffect(() => {
    const next = image || gradient ? { image, gradient, custom } : null;
    if (pending || layers.previous || sameWallpaper(layers.current.wallpaper, next)) return;
    let cancelled = false;
    const show = (next: Wallpaper) => {
      if (cancelled || sameWallpaper(layers.current.wallpaper, next)) return;
      const current = { id: layers.current.id + 1, wallpaper: next };
      setLayers(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || !incoming.current?.animate
        ? { current }
        : { current, previous: layers.current });
    };

    if (!image) {
      show(next);
    } else {
      const cache = decoded.current;
      let ready = cache.get(image);
      if (!ready) {
        const asset = new Image();
        asset.src = image;
        ready = asset.decode().then(() => asset);
      }
      cache.delete(image);
      cache.set(image, ready);
      if (cache.size > 8) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      void ready.then(() => show(next), () => {
        if (cache.get(image) === ready) cache.delete(image);
        show(gradient ? { gradient } : null);
      });
    }
    return () => { cancelled = true; };
  }, [image, gradient, custom, pending, layers]);

  useLayoutEffect(() => {
    const element = incoming.current;
    if (!element) return;
    if (!layers.previous) {
      element.closest(".conversation-frame")?.querySelectorAll("[data-glass-ready]").forEach((host) => {
        host.dispatchEvent(new Event("glass-measure"));
      });
      return;
    }
    const animation = element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 220,
      easing: "ease-in-out",
    });
    void animation.finished.then(() => {
      setLayers({ current: layers.current });
    }, () => {});
    return () => animation.cancel();
  }, [layers]);

  return (
    <div aria-hidden="true" className="conversation-background" data-wallpaper-visible={layers.current.wallpaper || layers.previous?.wallpaper ? "" : undefined}>
      {[layers.previous, layers.current].map((layer) => layer && (
        <div
          key={layer.id}
          ref={layer === layers.current ? incoming : undefined}
          className="conversation-background-layer"
          data-custom-wallpaper={layer.wallpaper?.custom ? "" : undefined}
          style={{ backgroundImage: layer.wallpaper?.gradient }}
        >
          {layer.wallpaper?.image && <img alt="" src={layer.wallpaper.image} />}
        </div>
      ))}
    </div>
  );
}
