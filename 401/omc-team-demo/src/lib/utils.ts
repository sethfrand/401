export function formatDistanceMeters(distanceMeters?: number | null) {
  if (!distanceMeters) {
    return "—";
  }

  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

export function formatDurationSeconds(seconds?: number | null) {
  if (!seconds) {
    return "—";
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  if (hours === 0) {
    return `${minutes} min`;
  }
  return `${hours}h ${minutes}m`;
}

export function formatDate(date: Date | string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(date));
}

export function classNames(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}
