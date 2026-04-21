export function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .trim();
}

export function toPrettyDate(dateValue) {
  if (!dateValue) return "No date";

  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateValue;

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
