import { siteConfig } from '@/lib/seo/metadata';
import type { SiteSettings } from '@/lib/content-types';
import type { Category, Product } from '@/lib/data';
import type { BlogPost } from '@/lib/blog';

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** "9:00 AM" -> "09:00" */
function to24h(time: string) {
  const m = time.trim().match(/^(\d{1,2}):(\d{2})\s*([AP]M)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/**
 * Turns Site Settings lines such as "Monday - Friday: 9:00 AM - 6:00 PM IST" into
 * schema.org OpeningHoursSpecification. Lines it cannot read (e.g. "Sunday: Closed") are skipped.
 */
export function openingHoursJsonLd(lines: string[] = []) {
  return lines.flatMap((line) => {
    const m = line.match(/^(\w+)(?:\s*[-–]\s*(\w+))?\s*:\s*(\d{1,2}:\d{2}\s*[AP]M)\s*[-–]\s*(\d{1,2}:\d{2}\s*[AP]M)/i);
    if (!m) return [];
    const from = DAY_NAMES.findIndex((d) => d.toLowerCase() === m[1].toLowerCase());
    const to = m[2] ? DAY_NAMES.findIndex((d) => d.toLowerCase() === m[2].toLowerCase()) : from;
    const opens = to24h(m[3]);
    const closes = to24h(m[4]);
    if (from < 0 || to < from || !opens || !closes) return [];
    return [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: DAY_NAMES.slice(from, to + 1).map((d) => `https://schema.org/${d}`),
        opens,
        closes,
      },
    ];
  });
}

function postalAddress(settings?: SiteSettings) {
  const city = (settings?.address.city ?? siteConfig.address.addressLocality).replace(/\s*-\s*\d+$/, '');
  const country = settings?.address.country ?? siteConfig.address.addressCountry;
  return {
    '@type': 'PostalAddress',
    streetAddress: settings?.address.line1 ?? siteConfig.address.streetAddress,
    addressLocality: city,
    addressRegion: siteConfig.address.addressRegion,
    postalCode: settings?.address.postalCode ?? siteConfig.address.postalCode,
    addressCountry: /^india$/i.test(country) ? 'IN' : country,
  };
}

const organizationId = `${siteConfig.url}/#organization`;

export function organizationJsonLd(settings?: SiteSettings) {
  const phones = settings?.phones.map((p) => p.number) ?? [siteConfig.phone];
  const email = settings?.primaryEmail ?? siteConfig.email;

  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': organizationId,
    name: settings?.companyName ?? siteConfig.name,
    alternateName: [siteConfig.shortName, 'Clair'],
    description: siteConfig.organizationDescription,
    url: siteConfig.url,
    logo: siteConfig.ogImage,
    email,
    telephone: phones[0],
    foundingDate: '2006',
    address: postalAddress(settings),
    contactPoint: phones.map((telephone) => ({
      '@type': 'ContactPoint',
      contactType: 'customer service',
      telephone,
      email,
      areaServed: 'IN',
    })),
    ...(settings?.locations?.length ? { areaServed: settings.locations } : {}),
    sameAs: siteConfig.socialProfiles,
  };
}

export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteConfig.shortName,
    url: siteConfig.url,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteConfig.url}/products?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function localBusinessJsonLd(settings?: SiteSettings) {
  const phones = settings?.phones.map((p) => p.number) ?? [siteConfig.phone];
  const hours = openingHoursJsonLd(settings?.businessHours);

  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${siteConfig.url}/#localbusiness`,
    name: settings?.companyName ?? siteConfig.name,
    description: siteConfig.organizationDescription,
    image: siteConfig.ogImage,
    url: siteConfig.url,
    telephone: phones[0],
    email: settings?.primaryEmail ?? siteConfig.email,
    address: postalAddress(settings),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    parentOrganization: { '@id': organizationId },
    sameAs: siteConfig.socialProfiles,
    priceRange: '$$',
  };
}

export function faqPageJsonLd(faqs: { question: string; answer: string }[], path: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url: `${siteConfig.url}${path}`,
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}

export function productJsonLd(product: Product, category?: Category | null) {
  const image = product.image_url.startsWith('http')
    ? product.image_url
    : `${siteConfig.url}${product.image_url.startsWith('/') ? product.image_url : `/${product.image_url.replace(/^\.\//, '')}`}`;

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.short_description || product.description,
    image,
    url: `${siteConfig.url}/products/${product.slug}`,
    brand: {
      '@type': 'Brand',
      name: siteConfig.shortName,
    },
    ...(category
      ? {
          category: category.name,
        }
      : {}),
  };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function blogPostingJsonLd(post: BlogPost) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.seoDescription || post.excerpt,
    datePublished: post.publishedAt,
    author: { '@type': 'Organization', name: post.author },
    publisher: { '@type': 'Organization', name: siteConfig.name, logo: { '@type': 'ImageObject', url: siteConfig.ogImage } },
    mainEntityOfPage: `${siteConfig.url}/blog/${post.slug}`,
    ...(post.coverImageUrl ? { image: post.coverImageUrl.startsWith('http') ? post.coverImageUrl : `${siteConfig.url}${post.coverImageUrl}` } : {}),
    keywords: post.tags.join(', '),
  };
}

export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
