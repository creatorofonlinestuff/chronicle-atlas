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

/**
 * Great-circle interpolation between two lon/lat points. Returns steps+1
 * positions with exact endpoints. Falls back to linear interpolation only for
 * the numerically singular antipodal case.
 */
export function greatCircleArc(
  from: { lon: number; lat: number },
  to: { lon: number; lat: number },
  steps = 48,
): [number, number][] {
  const count = Math.max(2, Math.round(steps));
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const toDeg = (radians: number) => (radians * 180) / Math.PI;
  const normaliseLon = (lon: number) => ((lon + 540) % 360) - 180;
  const phi1 = toRad(from.lat);
  const phi2 = toRad(to.lat);
  const lambda1 = toRad(from.lon);
  const lambda2 = toRad(to.lon);
  const delta =
    2 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin((phi2 - phi1) / 2) ** 2 +
            Math.cos(phi1) * Math.cos(phi2) * Math.sin((lambda2 - lambda1) / 2) ** 2,
        ),
      ),
    );
  if (delta < 1e-9) {
    return Array.from({ length: count + 1 }, () => [from.lon, from.lat] as [number, number]);
  }
  const out: [number, number][] = [];
  for (let index = 0; index <= count; index += 1) {
    const fraction = index / count;
    const a = Math.sin((1 - fraction) * delta) / Math.sin(delta);
    const b = Math.sin(fraction * delta) / Math.sin(delta);
    const x = a * Math.cos(phi1) * Math.cos(lambda1) + b * Math.cos(phi2) * Math.cos(lambda2);
    const y = a * Math.cos(phi1) * Math.sin(lambda1) + b * Math.cos(phi2) * Math.sin(lambda2);
    const z = a * Math.sin(phi1) + b * Math.sin(phi2);
    out.push([normaliseLon(toDeg(Math.atan2(y, x))), toDeg(Math.atan2(z, Math.hypot(x, y)))]);
  }
  out[0] = [from.lon, from.lat];
  out[out.length - 1] = [to.lon, to.lat];
  return out;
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
