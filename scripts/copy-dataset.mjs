/**
 * Copies published content from one Sanity dataset to another, re-uploading every image
 * and file it references (the Free plan has no server-side dataset copy).
 *
 * Two uses:
 *   1. Site content into a test dataset (default types: everything except products):
 *        node copy-dataset.mjs --from=production --to=staging
 *   2. The Products catalogue into the live dataset:
 *        node copy-dataset.mjs --from=staging --to=production --types=productCategory,product --allow-production
 *
 * Usage:
 *   npm i @sanity/client@6
 *   SANITY_PROJECT_ID=zo3u8ikx SANITY_TOKEN=<editor token> node copy-dataset.mjs --from=.. --to=.. [--types=a,b]
 *     [--dry-run] [--concurrency=6] [--allow-production]
 *
 * Safe to re-run: documents keep their ids (createOrReplace) and Sanity de-duplicates files.
 */
import { createClient } from '@sanity/client';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .map((a) => a.replace(/^--/, '').split(/=(.*)/s))
    .map(([k, v]) => [k, v ?? true]),
);
const FROM = args.from || 'production';
const TO = args.to;
const DRY = !!args['dry-run'];
const TYPES = typeof args.types === 'string' ? args.types.split(',').map((t) => t.trim()).filter(Boolean) : null;
const CONCURRENCY = Number(args.concurrency || 6);

if (!TO || TO === FROM) {
  console.error('Pass --to=<target dataset> (different from --from).');
  process.exit(1);
}
if (TO === 'production' && !args['allow-production']) {
  console.error('Refusing to write to production without --allow-production.');
  process.exit(1);
}

const base = { projectId: process.env.SANITY_PROJECT_ID, token: process.env.SANITY_TOKEN, apiVersion: '2024-10-01', useCdn: false };
const src = createClient({ ...base, dataset: FROM });
const dst = createClient({ ...base, dataset: TO });

const SKIP_TYPES = ['product', 'category', 'productCategory', 'sanity.imageAsset', 'sanity.fileAsset'];

async function withRetry(fn, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

async function main() {
  const docs = TYPES
    ? await src.fetch(`*[!(_id in path("drafts.**")) && _type in $types]`, { types: TYPES })
    : await src.fetch(`*[!(_id in path("drafts.**")) && !(_id in path("_.**")) && !(_type in $skip)]`, { skip: SKIP_TYPES });
  console.log(`${docs.length} documents in "${FROM}"${TYPES ? ` (${TYPES.join(', ')})` : ''}`);

  const refs = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === 'object') {
      if (typeof v._ref === 'string' && /^(image|file)-/.test(v._ref)) refs.add(v._ref);
      Object.values(v).forEach(walk);
    }
  };
  docs.forEach(walk);
  console.log(`${refs.size} images and files to copy`);

  // Asset details in one query.
  const assets = new Map(
    (await src.fetch(`*[_id in $ids]{_id, _type, url, originalFilename}`, { ids: [...refs] })).map((a) => [a._id, a]),
  );

  const map = new Map();
  const queue = [...refs];
  let done = 0;
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift();
      const a = assets.get(id);
      if (!a?.url) {
        console.warn(`  asset not found: ${id}`);
        continue;
      }
      if (DRY) {
        map.set(id, id);
        continue;
      }
      try {
        const buf = await withRetry(async () => {
          const res = await fetch(a.url);
          if (!res.ok) throw new Error(`download ${res.status}`);
          return Buffer.from(await res.arrayBuffer());
        });
        const kind = a._type === 'sanity.imageAsset' ? 'image' : 'file';
        const up = await withRetry(() => dst.assets.upload(kind, buf, { filename: a.originalFilename || id }));
        map.set(id, up._id);
      } catch (e) {
        console.warn(`  FAILED ${id}: ${e.message}`);
      }
      if (++done % 100 === 0) console.log(`  ${done}/${refs.size} assets`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const missing = [...refs].filter((r) => !map.has(r));
  if (missing.length) {
    console.error(`${missing.length} assets could not be copied; no documents written. Re-run to retry.`);
    process.exit(1);
  }

  const remap = (v) => {
    if (Array.isArray(v)) return v.map(remap);
    if (v && typeof v === 'object') {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = k === '_ref' && map.has(x) ? map.get(x) : remap(x);
      return o;
    }
    return v;
  };

  // A document id already used in the target by a different type (e.g. an old "category"
  // with the same id as a new "productCategory") cannot be replaced; give ours a new id.
  const existing = new Map(
    (await dst.fetch(`*[_id in $ids]{_id, _type}`, { ids: docs.map((d) => d._id) })).map((d) => [d._id, d._type]),
  );
  for (const d of docs) {
    if (existing.has(d._id) && existing.get(d._id) !== d._type) {
      const fresh = `${d._type}-${d._id.replace(/^[a-zA-Z]+-/, '')}`;
      console.log(`  id ${d._id} is taken by a ${existing.get(d._id)} in "${TO}"; using ${fresh}`);
      map.set(d._id, fresh);
      d._id = fresh;
    }
  }

  if (DRY) {
    console.log('Dry run: nothing written.');
    return;
  }
  // Categories first so product references resolve; then products in batches.
  const ordered = [...docs].sort((a, b) => (a._type === 'productCategory' ? -1 : 0) - (b._type === 'productCategory' ? -1 : 0));
  for (let j = 0; j < ordered.length; j += 50) {
    const tx = dst.transaction();
    ordered.slice(j, j + 50).forEach((d) => {
      const { _rev, _updatedAt, _createdAt, ...rest } = d; // eslint-disable-line @typescript-eslint/no-unused-vars
      tx.createOrReplace(remap(rest));
    });
    await withRetry(() => tx.commit());
  }
  console.log(`Copied ${docs.length} documents and ${map.size} assets to "${TO}".`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
