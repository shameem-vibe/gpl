import { describe, expect, it } from "vitest";
import { adoptServerState } from "@/domain/scoring/sync";
import { Match } from "./helpers";

describe("scoring console: server copy versus what is on screen", () => {
  const m = new Match().start();
  /** The real server numbers every event; the test helper does not, so the numbers are set here. */
  const snap = (n: number) => ({ ...structuredClone(m.state), lastSeq: n });
  const at0 = snap(1);
  m.ball(4); const at1 = snap(2);
  m.ball(6); const at2 = snap(3);

  it("shows the server copy when it is newer or the same", () => {
    expect(adoptServerState(at1, at2)).toBe(at2);
    expect(adoptServerState(at1, at1)).toBe(at1);
  });
  it("keeps what is on screen when the server copy is OLDER (the page-load copy arriving after a save)", () => {
    expect(adoptServerState(at2, at0)).toBe(at2);
    expect(adoptServerState(at2, at1)).toBe(at2);
  });
  it("a refresh that lands after the next ball was already scored does not undo that ball", () => {
    let screen = at1;
    screen = adoptServerState(screen, at0);     // stale page-load copy as the first save completes
    expect(screen.innings[0]!.runs).toBe(4);
    screen = at2;                                // the next ball is scored locally
    screen = adoptServerState(screen, at1);     // the refresh for the first ball finally arrives
    expect(screen.innings[0]!.runs).toBe(10);
  });
});
