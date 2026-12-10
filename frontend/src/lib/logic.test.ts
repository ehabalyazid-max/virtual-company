import { describe, expect, it } from "vitest";
import {
  canTransition, floorOfDesk, formatTokens, looksLikeWorkOrder, toneFor,
} from "./logic";

describe("task status machine (frontend mirror)", () => {
  it("allows the happy path", () => {
    expect(canTransition("Pending", "Assigned")).toBe(true);
    expect(canTransition("Assigned", "In Progress")).toBe(true);
    expect(canTransition("In Progress", "Waiting for Approval")).toBe(true);
    expect(canTransition("Waiting for Approval", "Under Review")).toBe(true);
    expect(canTransition("Under Review", "Completed")).toBe(true);
  });

  it("rejects illegal jumps", () => {
    expect(canTransition("Pending", "Completed")).toBe(false);
    expect(canTransition("Completed", "In Progress")).toBe(false);
    expect(canTransition("Cancelled", "Completed")).toBe(false);
  });

  it("treats same-status as no-op", () => {
    expect(canTransition("Completed", "Completed")).toBe(true);
  });
});

describe("status tones", () => {
  it("maps known statuses", () => {
    expect(toneFor("Completed")).toBe("green");
    expect(toneFor("needs_intervention")).toBe("red");
    expect(toneFor("whatever")).toBe("slate");
  });
});

describe("world helpers", () => {
  it("reads floor from desk position", () => {
    expect(floorOfDesk({ floor: 2, x: 0, z: 0 })).toBe(2);
    expect(floorOfDesk(null)).toBe(0);
  });
});

describe("CEO work-order detection", () => {
  it("matches imperative instructions", () => {
    expect(looksLikeWorkOrder("Create a market research plan")).toBe(true);
    expect(looksLikeWorkOrder("Run the weekly report")).toBe(true);
  });
  it("ignores chit-chat", () => {
    expect(looksLikeWorkOrder("hello there, how are you?")).toBe(false);
  });
});

describe("formatting", () => {
  it("abbreviates tokens", () => {
    expect(formatTokens(500)).toBe("500");
    expect(formatTokens(45_000)).toBe("45.0k");
    expect(formatTokens(2_500_000)).toBe("2.5M");
  });
});
