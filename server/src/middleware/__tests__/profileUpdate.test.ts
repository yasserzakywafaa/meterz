import { describe, expect, it } from "vitest";

import { pickProfileUpdate } from "@yasserzakywafaa/server-core";

describe("pickProfileUpdate", () => {
  it("keeps only editable profile fields", () => {
    expect(
      pickProfileUpdate({ name: { givenName: "A" }, role: "super_admin", subscription: { id: "sub_x" }, status: "active" }),
    ).toEqual({ name: { givenName: "A" } });
  });

  it("refuses Mongo operator keys and empty updates", () => {
    expect(pickProfileUpdate({ preferences: { $set: { role: "admin" } } })).toBeUndefined();
    expect(pickProfileUpdate({ "preferences.theme": "dark" })).toBeUndefined();
    expect(pickProfileUpdate({ role: "admin" })).toBeUndefined();
    expect(pickProfileUpdate(null)).toBeUndefined();
  });

  it("rejects very deep nesting without overflowing the stack", () => {
    let deep: Record<string, unknown> = {};
    for (let i = 0; i < 10_000; i++) deep = { a: deep };
    expect(() => pickProfileUpdate({ preferences: deep })).not.toThrow();
    expect(pickProfileUpdate({ preferences: deep })).toBeUndefined();
    expect(pickProfileUpdate({ preferences: { a: { b: { c: 1 } } } })).toEqual({ preferences: { a: { b: { c: 1 } } } });
  });
});

describe("pickProjectUpdate", () => {
  it("keeps editable project fields, drops ownership", async () => {
    const { pickProjectUpdate } = await import("../../services/projectService");
    expect(pickProjectUpdate({ name: "P", workspaceId: "w2", userId: "u2", _id: "x" })).toEqual({ name: "P" });
    expect(pickProjectUpdate({ workspaceId: "w2" })).toBeUndefined();
  });
});
