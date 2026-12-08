import contentService from '@/lib/content';
import blogService from '@/lib/blog';
import { categoryPath, getCatalog } from '@/lib/catalog';
import { SHOW_PRODUCTS_IN_HEADER } from '@/lib/routes';
import { siteConfig } from '@/lib/seo/metadata';
import { contactFaqs, generalFaqs } from '@/lib/seo/faqs';

export const dynamic = 'force-static';

/**
 * /llms.txt — a plain-text summary of the site for AI assistants and answer engines
 * (see https://llmstxt.org). Built at deploy time from Site Settings, the catalogue and
 * the blog, so it stays in step with the site.
 */
export async function GET() {
  const [settings, catalog, posts] = await Promise.all([
    contentService.getSiteSettings(),
    getCatalog().catch(() => ({ categories: [], products: [] })),
    blogService.getAllPosts(),
  ]);
  const url = siteConfig.url;
  const link = (title: string, path: string, note?: string) =>
    `- [${title}](${url}${path})${note ? `: ${note}` : ''}`;

  const lines: string[] = [
    `# ${settings.companyName} (${siteConfig.shortName})`,
    '',
    `> ${siteConfig.organizationDescription}`,
    '',
    '## Key facts',
    '',
    '- In business since 2006',
    `- Head office: ${settings.address.line1}, ${settings.address.city}, ${settings.address.country}`,
    `- Email: ${settings.primaryEmail}${settings.secondaryEmail ? `, ${settings.secondaryEmail}` : ''}`,
    `- Phone: ${settings.phones.map((p) => p.number).join(', ')}`,
    `- Business hours: ${settings.businessHours.join('; ')}`,
    `- Locations: ${settings.locations.join(', ')}`,
    '- Certifications: ISO 9001:2015, CE certified, RoHS compliant',
    `- Official website: ${url}`,
    '',
    '## Pages',
    '',
    link('Home', '/'),
    ...(SHOW_PRODUCTS_IN_HEADER ? [link('Products', '/products', 'architectural indoor and outdoor LED lighting, General Lighting, and Tortek by Clair wires and cables')] : []),
    link('Catalogues', '/catalogue', 'downloadable product catalogues and brochures'),
    link('Services', '/services', 'lighting design consultation, custom solutions, installation and technical support'),
    link('About', '/about', 'company background, mission, values and certifications'),
    link('Franchise', '/franchise', 'franchise partner programme and application'),
    link('Contact', '/contact', 'enquiry form, phone, email, address and hours'),
    link('Blog', '/blog', 'lighting guides and insights'),
  ];

  if (SHOW_PRODUCTS_IN_HEADER && catalog.categories.length) {
    const titles = {
      indoor: 'Indoor lighting',
      outdoor: 'Outdoor lighting',
      'general-lighting': 'General Lighting',
      'wires-and-cables': 'Wires & Cables (Tortek by Clair)',
    } as const;
    for (const group of ['indoor', 'outdoor', 'general-lighting', 'wires-and-cables'] as const) {
      const cats = catalog.categories.filter((c) => c.group === group);
      if (!cats.length) continue;
      lines.push('', `## ${titles[group]}`, '');
      lines.push(...cats.map((c) => link(c.title, categoryPath(c), c.description?.split('. ')[0])));
    }
  }

  if (posts.length) {
    lines.push('', '## Blog', '');
    lines.push(...posts.slice(0, 20).map((p) => link(p.title, `/blog/${p.slug}`, p.seoDescription || p.excerpt)));
  }

  lines.push('', '## FAQ', '');
  for (const faq of [...contactFaqs(settings), ...generalFaqs(settings, catalog.categories)]) {
    lines.push(`### ${faq.question}`, '', faq.answer, '');
  }

  return new Response(lines.join('\n').trim() + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
