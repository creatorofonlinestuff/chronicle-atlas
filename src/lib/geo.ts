export function haversineKm(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pointAlongLine(
  coordinates: [number, number][],
  fraction: number,
): [number, number] | null {
  if (coordinates.length === 0) return null;
  if (coordinates.length === 1) return coordinates[0];
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const d = haversineKm(
      { lon: coordinates[i - 1][0], lat: coordinates[i - 1][1] },
      { lon: coordinates[i][0], lat: coordinates[i][1] },
    );
    lengths.push(d);
    total += d;
  }
  if (total <= 0) return coordinates[0];
  let target = Math.min(1, Math.max(0, fraction)) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (target <= lengths[i] || i === lengths.length - 1) {
      const ratio = lengths[i] > 0 ? Math.min(1, target / lengths[i]) : 0;
      const [lon0, lat0] = coordinates[i];
      const [lon1, lat1] = coordinates[i + 1];
      return [lon0 + (lon1 - lon0) * ratio, lat0 + (lat1 - lat0) * ratio];
    }
    target -= lengths[i];
  }
  return coordinates[coordinates.length - 1];
}
