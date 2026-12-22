import { describe, expect, it } from "vitest";

import { pickProfileUpdate } from "../../utils/profileUpdate";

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
});
