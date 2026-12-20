type Box = { x: number; y: number; width: number; height: number };

// Count only cards with at least half the available area visible, including
// large-text cards taller than the viewport.
export function isExposed(view: Box, card: Box) {
  const width = Math.min(view.x + view.width, card.x + card.width) - Math.max(view.x, card.x);
  const height = Math.min(view.y + view.height, card.y + card.height) - Math.max(view.y, card.y);
  return width > 0 && height > 0 &&
    width * height >= 0.5 * Math.min(view.width, card.width) * Math.min(view.height, card.height);
}
