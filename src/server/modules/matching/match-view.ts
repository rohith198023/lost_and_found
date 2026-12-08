interface MatchItemLocation {
  ownerId: string;
  locationDescription: string;
  location: {
    city: string | null;
    state: string | null;
    country: string | null;
  } | null;
}

interface MatchViewer {
  id: string;
  role: string;
}

export function serializeMatchItemForViewer<T extends MatchItemLocation>(
  item: T,
  viewer: MatchViewer
): Omit<T, "location"> {
  const { location, ...visibleItem } = item;
  const canViewExactLocation =
    viewer.role === "ADMIN" || viewer.id === item.ownerId;

  if (canViewExactLocation) {
    return visibleItem;
  }

  return {
    ...visibleItem,
    locationDescription:
      [
        location?.city,
        location?.state,
        location?.country,
      ]
        .filter(Boolean)
        .join(", ") || "Approximate area",
  };
}
