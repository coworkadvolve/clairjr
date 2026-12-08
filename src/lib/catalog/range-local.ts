/**
 * Development only: preview the General Lighting and Wires & Cables pages before the Sanity import.
 * Set RANGE_FIXTURE_DIR to the client's package folder (clair-general-lighting-and-wires-package) and
 * link its files at public/dev-media/range. The live architectural products still come from Sanity.
 * Never set in production.
 */
import fs from 'node:fs';
import path from 'node:path';

import type { CatalogFile, CatalogImage, Group, Line, Product, ProductSummary, RangeCatalogue } from './types';

const DIR = process.env.RANGE_FIXTURE_DIR;

interface FxTable {
  title?: string;
  columns: string[];
  rows: string[][];
  note?: string;
}

interface FxProduct {
  slug: string;
  name: string;
  group: Group;
  category: string;
  brand: string;
  tagline: string;
  intro: string[];
  featuresTitle: string;
  features: string[];
  keyFigures: { value: string; label: string }[];
  specifications: { label: string; value: string }[];
  construction: { layer: string; detail: string }[];
  itemCodes: FxTable | null;
  tables: FxTable[];
  photos: string[];
  catalogue: { file: string; page: number; pdfPage: number; pageImage: string } | null;
  datasheet: string | null;
  datasheetNote: string | null;
  related: string[];
}

interface FxCategory {
  slug: string;
  title: string;
  group: Group;
  section: string | null;
  description: string;
  icon: string;
  order: number;
  architecturalAlternatives: { title: string; url: string }[];
}

const media = (p: string) => `/dev-media/range/${p}`;
const img = (p?: string | null): CatalogImage | null => (p ? { url: media(p) } : null);
const file = (p?: string | null): CatalogFile | null => {
  if (!p) return null;
  const abs = path.join(DIR as string, p);
  return {
    url: media(p),
    bytes: fs.existsSync(abs) ? fs.statSync(abs).size : null,
    filename: path.basename(p),
    ext: path.extname(p).slice(1),
  };
};
const table = (t: FxTable | null | undefined) => (t ? { ...t, rows: t.rows.map((cells) => ({ cells })) } : null);

let cache: {
  categories: FxCategory[];
  products: ProductSummary[];
  catalogues: RangeCatalogue[];
  full: Map<string, Product>;
} | null = null;

export function rangeFixture() {
  if (!DIR || (process.env.NODE_ENV === 'production' && !process.env.RANGE_FIXTURE_ALLOW_BUILD)) return null;
  if (cache) return cache;
  const read = <T,>(f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) as T;
  const categories = read<FxCategory[]>('data/categories.json');
  const raw = read<FxProduct[]>('data/products.json');
  const byCat = new Map(categories.map((c) => [c.slug, c]));
  const full = new Map<string, Product>();

  const products: ProductSummary[] = raw.map((p) => {
    const c = byCat.get(p.category) as FxCategory;
    const primary = { slug: c.slug, title: c.title, group: c.group };
    const summary: ProductSummary = {
      slug: p.slug,
      name: p.name,
      kind: null,
      primary,
      categories: [c.slug],
      photo: img(p.photos[0]),
      mounting: null,
      optic: null,
      power: null,
      line: p.group as Line,
      tagline: p.tagline,
      brand: p.brand,
      codes: p.itemCodes ? p.itemCodes.rows.map((r) => r[0]) : [],
    };
    full.set(p.slug, {
      ...summary,
      features: p.features,
      specifications: {},
      specificationGroups: [],
      iconStrip: [],
      versions: [],
      moreVersionsInCatalogue: false,
      finishes: [],
      lightDistribution: [],
      colourTemperatures: [],
      photos: p.photos.map((x) => img(x) as CatalogImage),
      dimensionDrawings: [],
      cataloguePages: [],
      catalogue: file(p.catalogue?.file),
      datasheet: file(p.datasheet),
      documents: [],
      allCategories: [primary],
      intro: p.intro,
      featuresTitle: p.featuresTitle,
      keyFigures: p.keyFigures,
      specList: p.specifications,
      construction: p.construction,
      itemCodes: table(p.itemCodes),
      tables: p.tables.map((t) => table(t)!),
      cataloguePage: p.catalogue?.page ?? null,
      cataloguePdfPage: p.catalogue?.pdfPage ?? null,
      cataloguePageImage: img(p.catalogue?.pageImage),
      datasheetNote: p.datasheetNote,
      related: p.related,
    });
    return summary;
  });

  const pages = (g: string) =>
    fs
      .readdirSync(path.join(DIR, 'catalogue-pages', g))
      .filter((f) => f.endsWith('.jpg'))
      .sort()
      .map((f) => img(`catalogue-pages/${g}/${f}`) as CatalogImage);
  const catalogues: RangeCatalogue[] = [
    {
      group: 'general-lighting',
      title: 'General Lighting catalogue',
      file: file('catalogues/clair-general-lighting-catalogue-2026.pdf'),
      pages: pages('general-lighting'),
    },
    {
      group: 'wires-and-cables',
      title: 'Wires & Cables catalogue',
      file: file('catalogues/tortek-wires-and-cables-catalogue.pdf'),
      pages: pages('wires-and-cables'),
    },
  ];

  cache = { categories, products, catalogues, full };
  return cache;
}
