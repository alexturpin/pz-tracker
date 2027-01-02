import { project, type Camera, type Point } from "./geometry";

// React owns the buttons and labels. Their screen positions are painted
// alongside the canvas, including when React commits a new marker mid-pan.
export function markerLayer(initial: Camera) {
  let painted = initial;
  const markers = new Map<HTMLElement | SVGSVGElement, Point & { z: number }>();

  function position(el: HTMLElement | SVGSVGElement, point: Point & { z: number }) {
    const { x, y } = project(painted, point.x, point.y, point.z);
    el.style.translate = x + "px " + y + "px";
  }

  return {
    at({ x, y }: Point, z = 0) {
      return (el: HTMLElement | SVGSVGElement | null) => {
        if (!el) return;
        const point = { x, y, z };
        markers.set(el, point);
        position(el, point);
        return () => {
          markers.delete(el);
        };
      };
    },
    paint(view: Camera) {
      if (painted === view) return;
      painted = view;
      for (const [el, point] of markers) position(el, point);
    },
  };
}
