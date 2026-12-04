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

// jsdom applies the popover UA stylesheet without implementing its top layer.
if (!HTMLElement.prototype.showPopover) {
  Object.defineProperties(HTMLElement.prototype, {
    showPopover: {
      configurable: true,
      value(this: HTMLElement) {
        this.style.display = "block";
      },
    },
    hidePopover: {
      configurable: true,
      value(this: HTMLElement) {
        this.style.removeProperty("display");
      },
    },
  });
}
