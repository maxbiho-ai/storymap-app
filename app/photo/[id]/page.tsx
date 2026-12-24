import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AppSwitcher from "@/components/AppSwitcher";
import JsonLd from "@/components/seo/JsonLd";
import { cameraLine, captureInfo, clip, exposureLine, photoAlt, photoCountry, photoHeading, photoStory } from "@/lib/photoText";
import MapCta from "@/components/site/MapCta";
import SiteFooter from "@/components/site/SiteFooter";
import { getGpsPrivacy, getPhotosAt, getPublicPhoto } from "@/lib/server/publicContent";
import { absoluteUrl, CANONICAL_ORIGIN, CREATOR_NAME, CREDIT_TEXT, photoPath, SITE_NAME } from "@/lib/site";
import type { Photo } from "@/types/photo";

// Rendered on first visit, then cached; a deleted or hidden photo drops out within 5 minutes
export const revalidate = 300;
export const generateStaticParams = async () => [];

type Props = { params: Promise<{ id: string }> };

function pageTitle(p: Photo) {
  const heading = photoHeading(p);
  const place = p.location_name?.trim();
  return `${heading}${place && place !== heading ? ` — ${place}` : ""} | Travel Photography & GPS Route | ${SITE_NAME}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getPublicPhoto((await params).id);
  if (!p) return { title: `Photo not found · ${SITE_NAME}`, robots: { index: false } };
  const title = pageTitle(p);
  const info = captureInfo(p);
  const facts = [p.location_name, info?.phase, cameraLine(p)].filter(Boolean).join(" · ");
  const description = clip((p.story || p.description) ? photoStory(p) : `${photoHeading(p)}: ${facts}. EXIF, location and light phase on ${SITE_NAME}.`);
  const url = absoluteUrl(photoPath(p.id));
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: SITE_NAME,
      type: "article",
      images: [{ url: p.photo_url, alt: photoAlt(p), ...(p.width && p.height ? { width: p.width, height: p.height } : {}) }],
    },
    twitter: { card: "summary_large_image", title, description, images: [p.photo_url] },
    robots: { index: true, follow: true, "max-image-preview": "large" },
  };
}

export default async function PhotoPage({ params }: Props) {
  const p = await getPublicPhoto((await params).id);
  if (!p) notFound();

  const heading = photoHeading(p);
  const alt = photoAlt(p);
  const story = photoStory(p);
  const country = photoCountry(p);
  const info = captureInfo(p);
  const images = p.image_urls?.length ? p.image_urls : [p.photo_url];
  const nearby = p.location_name ? await getPhotosAt(p.location_name, p.id) : [];
  const url = absoluteUrl(photoPath(p.id));
  const gps = await getGpsPrivacy(p.user_id);
  // Other members' uploads keep their own credit
  const own = !p.photographer_name || /max\s*bi/i.test(p.photographer_name);
  const creator = own ? CREATOR_NAME : p.photographer_name!;

  const specs: [string, string | null | undefined][] = [
    ["Location", p.location_name],
    ["Country", country],
    ["GPS", gps === "hidden" ? null : `${gps === "approx" ? "≈ " : ""}${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`],
    ["Captured", info?.when],
    ["Light phase", info?.phase],
    ["Sun position", info?.sun],
    ["Camera", cameraLine(p)],
    ["Lens", p.lens],
    ["Exposure", exposureLine(p)],
    ["Photographer", p.photographer_name],
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ImageObject",
    "@id": `${url}#image`,
    url,
    contentUrl: p.photo_url,
    thumbnailUrl: p.thumb_url ?? p.photo_url,
    name: heading,
    description: clip(story, 500),
    ...(p.width && p.height ? { width: p.width, height: p.height } : {}),
    ...(p.taken_at ? { dateCreated: p.taken_at } : {}),
    uploadDate: p.created_at,
    creditText: own ? CREDIT_TEXT : creator,
    creator: { "@type": "Person", name: creator },
    copyrightNotice: `© ${creator}`,
    acquireLicensePage: CANONICAL_ORIGIN,
    contentLocation: {
      "@type": "Place",
      name: p.location_name ?? heading,
      ...(country ? { address: { "@type": "PostalAddress", addressCountry: country } } : {}),
      ...(gps === "hidden" ? {} : { geo: { "@type": "GeoCoordinates", latitude: p.latitude, longitude: p.longitude } }),
    },
  };

  return (
    <main className="min-h-dvh bg-neutral-950 px-4 pb-12 pt-6 text-neutral-200">
      <JsonLd data={jsonLd} />
      <article className="mx-auto max-w-4xl">
        <div className="flex flex-col items-start gap-2">
          <a href="/" className="text-xs font-black tracking-[0.25em] text-white">
            STORY<span className="text-amber-300">MAP</span>
          </a>
          <AppSwitcher />
        </div>
        <h1 className="mt-5 text-2xl font-semibold text-white sm:text-3xl" dir="auto">{heading}</h1>
        {p.location_name && (
          <p className="mt-1 text-sm text-neutral-400" dir="auto">
            📍 {p.location_name}
            {country && !p.location_name.includes(country) ? `, ${country}` : ""}
          </p>
        )}

        {images.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            alt={images.length > 1 ? `${alt} (${i + 1} of ${images.length})` : alt}
            {...(i === 0 ? { fetchPriority: "high" as const, width: p.width ?? undefined, height: p.height ?? undefined } : { loading: "lazy" as const })}
            className="mx-auto mt-5 h-auto max-h-[80dvh] w-auto max-w-full rounded-2xl bg-neutral-900 object-contain"
          />
        ))}

        <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed" dir="auto">{story}</p>

        <a href={`/?pin=${p.id}`} className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-amber-300 px-4 text-sm font-semibold text-neutral-900 hover:bg-amber-200">
          Open on the interactive map
        </a>

        <h2 className="mt-9 text-lg font-semibold text-white">Capture details</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {specs.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="border-b border-white/10 pb-2">
              <dt className="text-[11px] uppercase tracking-wide text-neutral-500">{k}</dt>
              <dd className="text-sm" dir="auto">{v}</dd>
            </div>
          ))}
        </dl>

        {nearby.length > 0 && (
          <section>
            <h2 className="mt-9 text-lg font-semibold text-white" dir="auto">More from {p.location_name}</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {nearby.map((n) => (
                <li key={n.id}>
                  <a href={photoPath(n.id)} title={photoHeading(n)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={n.thumb_url ?? n.photo_url} alt={photoAlt(n)} loading="lazy" className="aspect-square w-full rounded-xl bg-neutral-900 object-cover" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <MapCta />
      </article>
      <SiteFooter className="mt-10" />
    </main>
  );
}
