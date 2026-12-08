import type { ScoreState } from "@/domain/scoring/types";

/**
 * Decides which scoreboard the console shows when the server sends its copy. Event numbers only ever increase (an undo is also an
 * event), so a server copy with a LOWER number is older than what is already on screen and must be ignored. The console used to
 * adopt the page-load copy every time a save finished, which snapped the screen back to the old score until a manual reload.
 */
export function adoptServerState(onScreen: ScoreState, fromServer: ScoreState): ScoreState {
  return fromServer.lastSeq >= onScreen.lastSeq ? fromServer : onScreen;
}
