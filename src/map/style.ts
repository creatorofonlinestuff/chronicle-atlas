import type { StyleSpecification } from 'maplibre-gl';

export const OPENFREEMAP_SOURCE = {
  type: 'vector' as const,
  url: 'https://tiles.openfreemap.org/planet',
  attribution: '© OpenMapTiles · © OpenStreetMap contributors · Tiles: OpenFreeMap',
};

export const ARCHIVAL_STYLE: StyleSpecification = {
  version: 8,
  name: 'Chronicle Atlas · Archival',
  sources: {
    openmaptiles: OPENFREEMAP_SOURCE,
  },
  layers: [
    {
      id: 'paper',
      type: 'background',
      paint: { 'background-color': '#FAF3E8' },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: { 'fill-color': '#C9D8D2', 'fill-opacity': 0.92 },
    },
    {
      id: 'woodland',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
      paint: { 'fill-color': '#DFE4CF', 'fill-opacity': 0.55 },
    },
    {
      id: 'landuse-soft',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      paint: { 'fill-color': '#E8DFC8', 'fill-opacity': 0.2 },
    },
    {
      id: 'waterways',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      paint: {
        'line-color': '#A4C2BB',
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.4, 7, 1.1],
      },
    },
    {
      id: 'boundaries',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      // Some boundary features have a null admin_level; guard before comparing
      // so MapLibre does not emit a type warning.
      filter: ['all', ['has', 'admin_level'], ['<=', ['get', 'admin_level'], 4]],
      paint: {
        'line-color': '#8C7A63',
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 7, 1.2],
        'line-dasharray': [3, 2],
        'line-opacity': 0.7,
      },
    },
    {
      id: 'roads-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
      paint: {
        'line-color': '#CBBFA6',
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.2, 9, 0.9],
        'line-opacity': 0.5,
      },
    },
    {
      id: 'roads-major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
      paint: {
        'line-color': '#C4AE8A',
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.5, 9, 2.2],
        'line-opacity': 0.65,
      },
    },
    {
      id: 'rail-lines',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'rail'],
      paint: {
        'line-color': '#9A8568',
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.4, 9, 1.4],
        'line-dasharray': [2, 2],
        'line-opacity': 0.55,
      },
    },
  ],
};
