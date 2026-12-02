import "@testing-library/jest-dom/vitest";

// jsdom has no canvas renderer. Tests exercise the CSS treatment of glass controls.
Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
  configurable: true,
  writable: true,
  value: () => null,
});

Object.defineProperty(Element.prototype, "getAnimations", {
  configurable: true,
  value: () => [],
});
