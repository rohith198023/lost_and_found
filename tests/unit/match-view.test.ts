import { describe, expect, it } from "vitest";
import { serializeMatchItemForViewer } from "@/server/modules/matching/match-view";

const item = {
  id: "item-1",
  ownerId: "owner-1",
  title: "Found backpack",
  locationDescription: "123 Example Street, Seattle, WA",
  location: {
    city: "Seattle",
    state: "Washington",
    country: "United States",
  },
};

describe("Match item location visibility", () => {
  it("shows exact location only to the item's owner or an administrator", () => {
    expect(
      serializeMatchItemForViewer(item, { id: "owner-1", role: "USER" })
    ).toMatchObject({
      locationDescription: "123 Example Street, Seattle, WA",
    });
    expect(
      serializeMatchItemForViewer(item, { id: "admin-1", role: "ADMIN" })
    ).toMatchObject({
      locationDescription: "123 Example Street, Seattle, WA",
    });
  });

  it("returns only an approximate area to other match participants", () => {
    const result = serializeMatchItemForViewer(item, {
      id: "other-user",
      role: "USER",
    });

    expect(result.locationDescription).toBe(
      "Seattle, Washington, United States"
    );
    expect(result).not.toHaveProperty("location");
  });

  it("uses a generic label when no approximate location is available", () => {
    const result = serializeMatchItemForViewer(
      { ...item, location: null },
      { id: "other-user", role: "USER" }
    );

    expect(result.locationDescription).toBe("Approximate area");
  });
});
