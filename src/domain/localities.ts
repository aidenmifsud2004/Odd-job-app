/**
 * Maltese localities with approximate centre coordinates.
 * Used for proximity sorting without tracking anyone: we only ever compare
 * locality centres (or a single foreground location fix) — never exact addresses.
 */
export interface Locality {
  name: string;
  lat: number;
  lng: number;
  island: 'Malta' | 'Gozo';
}

export const LOCALITIES: Locality[] = [
  { name: 'Attard', lat: 35.8897, lng: 14.4425, island: 'Malta' },
  { name: 'Balzan', lat: 35.8975, lng: 14.4539, island: 'Malta' },
  { name: 'Birkirkara', lat: 35.8972, lng: 14.4611, island: 'Malta' },
  { name: 'Birżebbuġa', lat: 35.8258, lng: 14.5269, island: 'Malta' },
  { name: 'Bormla', lat: 35.8806, lng: 14.5222, island: 'Malta' },
  { name: 'Dingli', lat: 35.8614, lng: 14.3822, island: 'Malta' },
  { name: 'Fgura', lat: 35.8703, lng: 14.5133, island: 'Malta' },
  { name: 'Floriana', lat: 35.8958, lng: 14.5083, island: 'Malta' },
  { name: 'Għargħur', lat: 35.9242, lng: 14.4536, island: 'Malta' },
  { name: 'Għaxaq', lat: 35.8489, lng: 14.5172, island: 'Malta' },
  { name: 'Gudja', lat: 35.8492, lng: 14.5025, island: 'Malta' },
  { name: 'Gżira', lat: 35.9058, lng: 14.4881, island: 'Malta' },
  { name: 'Ħamrun', lat: 35.8847, lng: 14.4844, island: 'Malta' },
  { name: 'Iklin', lat: 35.9067, lng: 14.4528, island: 'Malta' },
  { name: 'Kalkara', lat: 35.8892, lng: 14.5328, island: 'Malta' },
  { name: 'Kirkop', lat: 35.8419, lng: 14.4853, island: 'Malta' },
  { name: 'Lija', lat: 35.9014, lng: 14.4472, island: 'Malta' },
  { name: 'Luqa', lat: 35.8597, lng: 14.4892, island: 'Malta' },
  { name: 'Marsa', lat: 35.8792, lng: 14.4953, island: 'Malta' },
  { name: 'Marsaskala', lat: 35.8622, lng: 14.5675, island: 'Malta' },
  { name: 'Marsaxlokk', lat: 35.8419, lng: 14.5431, island: 'Malta' },
  { name: 'Mellieħa', lat: 35.9564, lng: 14.3622, island: 'Malta' },
  { name: 'Mġarr', lat: 35.9197, lng: 14.3664, island: 'Malta' },
  { name: 'Mosta', lat: 35.9097, lng: 14.4261, island: 'Malta' },
  { name: 'Mqabba', lat: 35.8475, lng: 14.4683, island: 'Malta' },
  { name: 'Msida', lat: 35.8925, lng: 14.4883, island: 'Malta' },
  { name: 'Naxxar', lat: 35.9136, lng: 14.4436, island: 'Malta' },
  { name: 'Paola', lat: 35.8731, lng: 14.5075, island: 'Malta' },
  { name: 'Pembroke', lat: 35.9306, lng: 14.4764, island: 'Malta' },
  { name: 'Pietà', lat: 35.8931, lng: 14.4950, island: 'Malta' },
  { name: 'Qormi', lat: 35.8760, lng: 14.4720, island: 'Malta' },
  { name: 'Rabat', lat: 35.8817, lng: 14.3989, island: 'Malta' },
  { name: 'San Ġwann', lat: 35.9094, lng: 14.4786, island: 'Malta' },
  { name: 'San Pawl il-Baħar', lat: 35.9483, lng: 14.4017, island: 'Malta' },
  { name: 'Santa Venera', lat: 35.8908, lng: 14.4778, island: 'Malta' },
  { name: 'Siġġiewi', lat: 35.8542, lng: 14.4383, island: 'Malta' },
  { name: 'Sliema', lat: 35.9122, lng: 14.5042, island: 'Malta' },
  { name: 'St Julian’s', lat: 35.9183, lng: 14.4883, island: 'Malta' },
  { name: 'Swieqi', lat: 35.9225, lng: 14.4800, island: 'Malta' },
  { name: 'Ta’ Xbiex', lat: 35.8992, lng: 14.4944, island: 'Malta' },
  { name: 'Tarxien', lat: 35.8658, lng: 14.5150, island: 'Malta' },
  { name: 'Valletta', lat: 35.8989, lng: 14.5146, island: 'Malta' },
  { name: 'Żabbar', lat: 35.8761, lng: 14.5381, island: 'Malta' },
  { name: 'Żebbuġ', lat: 35.8719, lng: 14.4411, island: 'Malta' },
  { name: 'Żejtun', lat: 35.8558, lng: 14.5331, island: 'Malta' },
  { name: 'Żurrieq', lat: 35.8311, lng: 14.4742, island: 'Malta' },
  { name: 'Victoria', lat: 36.0444, lng: 14.2397, island: 'Gozo' },
  { name: 'Xagħra', lat: 36.0503, lng: 14.2642, island: 'Gozo' },
  { name: 'Nadur', lat: 36.0378, lng: 14.2942, island: 'Gozo' },
  { name: 'Xlendi', lat: 36.0294, lng: 14.2156, island: 'Gozo' },
  { name: 'Marsalforn', lat: 36.0717, lng: 14.2581, island: 'Gozo' },
];

export const LOCALITY_NAMES = LOCALITIES.map((l) => l.name);

export function findLocality(name: string | null | undefined): Locality | undefined {
  if (!name) return undefined;
  return LOCALITIES.find((l) => l.name === name);
}

/** Great-circle distance in kilometres. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Nearest locality to a coordinate — used after a one-off foreground location fix. */
export function nearestLocality(point: { lat: number; lng: number }): Locality {
  let best = LOCALITIES[0];
  let bestD = Infinity;
  for (const l of LOCALITIES) {
    const d = distanceKm(point, l);
    if (d < bestD) {
      best = l;
      bestD = d;
    }
  }
  return best;
}
