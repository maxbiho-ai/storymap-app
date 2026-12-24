import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AppSwitcher from "@/components/AppSwitcher";
import JsonLd from "@/components/seo/JsonLd";
import MapCta from "@/components/site/MapCta";
import SiteFooter from "@/components/site/SiteFooter";
import { ROUTES_PUBLIC } from "@/lib/features";
import { clip } from "@/lib/photoText";
import { allStops, fmtKm, FREE_TIPS, LIGHT_ICON, routeDistanceKm, TIP_ICON, type CuratedRoute } from "@/lib/readyRoutes";
import { getPublicPhotoIds, getPublishedRoute } from "@/lib/server/publicContent";
import { absoluteUrl, CREATOR_NAME, photoPath, routePath, SITE_NAME } from "@/lib/site";

export const revalidate = 300;
export const generateStaticParams = async () => [];

type Props = { params: Promise<{ slug: string }> };

const summary = (r: CuratedRoute) =>
  r.description?.trim() ||
  `${r.days}-day photography route${r.country ? ` in ${r.country}` : ""} with ${r.stops_count} stops, best light windows and GPS coordinates.`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!ROUTES_PUBLIC) return { title: `Ready Routes: under construction · ${SITE_NAME}`, robots: { index: false } };
  const r = await getPublishedRoute((await params).slug);
  if (!r) return { title: `Route not found · ${SITE_NAME}`, robots: { index: false } };
  const title = `${r.title}${r.country ? ` — ${r.country}` : ""} | Travel Photography & GPS Route | ${SITE_NAME}`;
  const description = clip(summary(r));
  const url = absoluteUrl(routePath(r.slug));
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
      ...(r.cover_url ? { images: [{ url: r.cover_url, alt: `${r.title} photography route` }] } : {}),
    },
    twitter: { card: "summary_large_image", title, description, ...(r.cover_url ? { images: [r.cover_url] } : {}) },
    robots: { index: true, follow: true, "max-image-preview": "large" },
  };
}

export default async function RoutePage({ params }: Props) {
  if (!ROUTES_PUBLIC) return <UnderConstruction />;
  const r = await getPublishedRoute((await params).slug);
  if (!r) notFound();

  const stops = allStops(r);
  const linked = await getPublicPhotoIds(stops.flatMap((s) => (s.photo_id ? [s.photo_id] : [])));
  const km = routeDistanceKm(r);
  const url = absoluteUrl(routePath(r.slug));
  const country = r.country ? { address: { "@type": "PostalAddress", addressCountry: r.country } } : {};

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    "@id": `${url}#route`,
    url,
    name: r.title,
    description: summary(r),
    ...(r.cover_url ? { image: r.cover_url } : {}),
    touristType: "Photographers",
    provider: { "@type": "Person", name: CREATOR_NAME },
    itinerary: {
      "@type": "ItemList",
      numberOfItems: stops.length,
      itemListElement: stops.map((s, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "TouristAttraction",
          name: s.name,
          ...(s.description ? { description: s.description } : {}),
          ...(s.thumb ? { image: s.thumb } : {}),
          ...country,
          geo: { "@type": "GeoCoordinates", latitude: s.latitude, longitude: s.longitude },
        },
      })),
    },
  };

  return (
    <main className="min-h-dvh bg-neutral-950 px-4 pb-12 pt-6 text-neutral-200">
      <JsonLd data={jsonLd} />
      <article className="mx-auto max-w-3xl">
        <div className="flex flex-col items-start gap-2">
          <a href="/" className="text-xs font-black tracking-[0.25em] text-white">
            STORY<span className="text-amber-300">MAP</span>
          </a>
          <AppSwitcher />
        </div>
        {r.country && <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">Photography route · {r.country}</p>}
        <h1 className="mt-1 text-2xl font-semibold text-white sm:text-3xl" dir="auto">{r.title}</h1>
        <p className="mt-1 text-sm text-neutral-400">
          {r.days} day{r.days === 1 ? "" : "s"} · {r.stops_count} stops{km > 0 ? ` · ≈ ${fmtKm(km)}` : ""}
        </p>

        {r.cover_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={r.cover_url}
            alt={`${r.title}${r.country ? `, ${r.country}` : ""}`}
            fetchPriority="high"
            className="mt-5 aspect-[16/9] w-full rounded-2xl bg-neutral-900 object-cover"
          />
        )}

        <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed" dir="auto">{summary(r)}</p>

        <a href={`/?route=${encodeURIComponent(r.slug)}`} className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-amber-300 px-4 text-sm font-semibold text-neutral-900 hover:bg-amber-200">
          Open on the interactive map
        </a>

        {r.plan.days.map((d, di) => (
          <section key={di}>
            <h2 className="mt-9 text-lg font-semibold text-white" dir="auto">
              Day {di + 1}
              {d.title ? `: ${d.title}` : ""}
            </h2>
            <ol className="mt-3 space-y-3">
              {d.stops.map((s, si) => (
                <li key={si} className="flex gap-3 rounded-2xl bg-white/[0.04] p-3">
                  {s.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={s.thumb}
                      alt={r.country ? `${s.name}, ${r.country}` : s.name}
                      loading="lazy"
                      className="h-20 w-20 shrink-0 rounded-xl bg-neutral-900 object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white" dir="auto">
                      {s.photo_id && linked.has(s.photo_id) ? (
                        <a href={photoPath(s.photo_id)} className="underline decoration-white/30 underline-offset-4">{s.name}</a>
                      ) : (
                        s.name
                      )}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      {s.light ? `${LIGHT_ICON[s.light]} ${s.light} · ` : ""}
                      {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}
                    </p>
                    {s.description && <p className="mt-1 text-xs leading-relaxed" dir="auto">{s.description}</p>}
                    {s.logistics && <p className="mt-1 text-xs leading-relaxed text-neutral-400" dir="auto">🅿️ {s.logistics}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {r.tips.length > 0 && (
          <section>
            <h2 className="mt-9 text-lg font-semibold text-white">Field tips</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {r.tips.slice(0, FREE_TIPS).map((t, i) => (
                <li key={i} dir="auto">
                  {TIP_ICON[t.kind]} {t.stop ? <strong>{t.stop}: </strong> : null}
                  {t.text}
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

function UnderConstruction() {
  return (
    <main className="flex min-h-dvh flex-col bg-neutral-950 text-neutral-200">
      <div className="mx-auto w-full max-w-xl flex-1 px-5 py-16 text-center">
        <p className="text-4xl" aria-hidden>🚧</p>
        <h1 className="mt-3 text-2xl font-semibold text-white">Ready Routes: Under Construction</h1>
        <p className="mt-2 text-sm text-neutral-400">We&apos;re finalizing field-verified, curated photography routes. This one will be back once it has been checked.</p>
        <MapCta />
      </div>
      <SiteFooter />
    </main>
  );
}
