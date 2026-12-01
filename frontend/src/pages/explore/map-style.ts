import { useEffect, useMemo, useState } from 'react';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { StyleSpecification } from 'maplibre-gl';

const baseStyleUrl = 'https://tiles.openfreemap.org/styles/liberty';
const fallbackStyleUrl = 'https://tiles.openfreemap.org/styles/positron';

const palette = {
  mainRoad: '#bfc3c2',
  minorRoad: '#e2e4e2',
  roadCasing: '#b3b8b6',
  water: '#c6dfe6',
};

let cachedStyle: StyleSpecification | undefined;
let inFlightStyle: Promise<StyleSpecification | string> | undefined;

function withPastelPalette(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map(layer => {
      if (!('source-layer' in layer)) return layer;
      const sourceLayer = layer['source-layer'];
      if (sourceLayer === 'water' && layer.type === 'fill') {
        return { ...layer, paint: { ...layer.paint, 'fill-color': palette.water } };
      }
      if (layer.type !== 'line') return layer;
      if (sourceLayer === 'waterway') {
        return { ...layer, paint: { ...layer.paint, 'line-color': palette.water } };
      }
      if (sourceLayer !== 'transportation' || /rail|ferry/.test(layer.id)) return layer;
      const color = /cas(e|ing)/.test(layer.id)
        ? palette.roadCasing
        : /motorway|trunk|primary|secondary/.test(layer.id) ? palette.mainRoad : palette.minorRoad;
      return { ...layer, paint: { ...layer.paint, 'line-color': color } };
    }),
  };
}

function withNightPalette(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.filter(layer => layer.type !== 'raster').map(layer => {
      const source = 'source-layer' in layer ? layer['source-layer'] : '';
      const id = layer.id;
      if (layer.type === 'background') return { ...layer, paint: { ...layer.paint, 'background-color': '#303E4E' } };
      if (layer.type === 'fill') {
        let color = '#303E4E';
        if (source === 'water') color = '#20366B';
        else if (source === 'park' || /wood|grass|wetland|cemetery|pitch/.test(id)) color = '#12574F';
        else if (source === 'building') color = '#394656';
        else if (source === 'aeroway') color = '#414D5B';
        return { ...layer, paint: { ...layer.paint, 'fill-color': color, 'fill-outline-color': color } };
      }
      if (layer.type === 'fill-extrusion') return { ...layer, paint: { ...layer.paint, 'fill-extrusion-color': '#394656' } };
      if (layer.type === 'line') {
        let color = '#505D70';
        if (source === 'waterway') color = '#20366B';
        else if (source === 'park') color = '#12574F';
        else if (/casing/.test(id)) color = '#303E4E';
        else if (/motorway/.test(id)) color = '#919DB5';
        else if (/primary|secondary|tertiary|trunk/.test(id)) color = '#8290A8';
        return { ...layer, paint: { ...layer.paint, 'line-color': color } };
      }
      if (layer.type === 'symbol' && layer.layout?.['text-field']) {
        return { ...layer, paint: { ...layer.paint, 'text-color': '#C4CEDD', 'text-halo-color': '#303E4E' } };
      }
      return layer;
    }),
  };
}

function loadIncidentMapStyle(): Promise<StyleSpecification | string> {
  if (cachedStyle) return Promise.resolve(cachedStyle);
  if (!inFlightStyle) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    inFlightStyle = fetch(baseStyleUrl, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`Map style: HTTP ${response.status}`);
        return response.json() as Promise<StyleSpecification>;
      })
      .then(base => {
        cachedStyle = withPastelPalette(base);
        return cachedStyle;
      })
      .catch(async () => {
        const response = await fetch(fallbackStyleUrl);
        if (!response.ok) return fallbackStyleUrl;
        const fallback = await response.json() as StyleSpecification;
        return withPastelPalette(fallback);
      })
      .catch(() => fallbackStyleUrl)
      .finally(() => {
        clearTimeout(timeout);
        inFlightStyle = undefined;
      });
  }
  return inFlightStyle;
}

// Shared cartography for every UrbanPulse map, including ticket previews.
export function useIncidentMapStyle() {
  const scheme = useColorScheme();
  const [style, setStyle] = useState<StyleSpecification | string | null>(() => cachedStyle ?? null);

  useEffect(() => {
    let active = true;
    void loadIncidentMapStyle().then(result => { if (active) setStyle(result); });
    return () => { active = false; };
  }, []);

  return useMemo(() => scheme === 'dark' && style && typeof style !== 'string' ? withNightPalette(style) : style, [scheme, style]);
}
