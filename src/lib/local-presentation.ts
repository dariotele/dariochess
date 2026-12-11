import type { Color } from "./chess-utils";
import type { Settings } from "./settings-model";

export type LocalPresentationMode = Settings["localPresentationMode"];

export interface LocalPresentation {
  boardOrientation: Color;
  topColor: Color;
  bottomColor: Color;
  topPanelRotation: 0 | 180;
  automaticFlip: boolean;
}

/** Pure presentation-only mapping; it never changes or reloads the chess position. */
export function localPresentation(mode: LocalPresentationMode, turn: Color, manuallyFlipped = false): LocalPresentation {
  if (mode === "two-sided") {
    return { boardOrientation: "w", topColor: "b", bottomColor: "w", topPanelRotation: 180, automaticFlip: false };
  }
  const boardOrientation: Color = mode === "auto-turn" ? turn : manuallyFlipped ? "b" : "w";
  return {
    boardOrientation,
    topColor: boardOrientation === "w" ? "b" : "w",
    bottomColor: boardOrientation === "w" ? "w" : "b",
    topPanelRotation: 0,
    automaticFlip: mode === "auto-turn",
  };
}
