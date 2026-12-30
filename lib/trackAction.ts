/** Reports a click that has no element of its own (a shape drawn on the map canvas) to track.js, which reads data-track from DOM clicks. */
export function trackAction(name: string): void {
  const el = document.createElement("span");
  el.dataset.track = name;
  document.body.appendChild(el);
  el.click();
  el.remove();
}
