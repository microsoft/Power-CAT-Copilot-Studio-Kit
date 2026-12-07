import { describe, expect, it } from "vitest";
import { cornerOccupiedHeight } from "../hooks/useCornerOccupiedHeight";

const W = 1280;
const H = 800;
/** A badge pinned `bottom` px above the window's bottom edge and 24 px from the right, 44 px tall. */
const badge = (bottom: number, width = 300) => ({ top: H - bottom - 44, bottom: H - bottom, left: W - 24 - width, right: W - 24 });

describe("cornerOccupiedHeight", () => {
  it("is 0 when no other badges are in the bottom-right corner", () => {
    expect(cornerOccupiedHeight([], W, H)).toBe(0);
  });

  it("covers the Agent Review Tool's stacked review badges (24, 80 and 136 px from the bottom)", () => {
    expect(cornerOccupiedHeight([badge(24)], W, H)).toBe(68);
    expect(cornerOccupiedHeight([badge(24), badge(80), badge(136)], W, H)).toBe(180);
  });

  it("ignores fixed elements that aren't corner badges", () => {
    const leftSide = { top: H - 68, bottom: H - 24, left: 24, right: 324 };
    const tallPanel = { top: 100, bottom: H, left: W - 400, right: W };
    const higherUp = { top: 100, bottom: 144, left: W - 324, right: W - 24 };
    const hidden = { top: 0, bottom: 0, left: 0, right: 0 };
    expect(cornerOccupiedHeight([leftSide, tallPanel, higherUp, hidden], W, H)).toBe(0);
  });
});
