import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/site/SiteFooter";
import { absoluteUrl, CONTACT_EMAIL, CREATOR_NAME, OG_IMAGE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of Service · StoryMap",
  description: "The terms for using StoryMap during the beta.",
  alternates: { canonical: absoluteUrl("/terms") },
  openGraph: { title: "Terms of Service · StoryMap", url: absoluteUrl("/terms"), siteName: "StoryMap", type: "website", images: [OG_IMAGE] },
};

const SECTIONS: [string, string[]][] = [
  ["Who runs StoryMap", [`StoryMap (map.mscape.net) is operated by ${CREATOR_NAME} (MaxBi). Contact: ${CONTACT_EMAIL}. By using the site you agree to these terms.`]],
  ["Beta service", ["StoryMap is in beta. Features, limits and plans can change, and the service can be unavailable or lose data. Keep your own copies of your photographs.", "Nothing is charged during the beta. Before anything becomes paid we will say so clearly and you will have to choose it."]],
  ["Accounts and uploading", ["Browsing is open to everyone. Every signed-in account can upload up to 100 photos; VIP (unlimited uploads) is granted on request or by invite code. We may turn uploading off for an account that breaks these terms. Keep your sign-in secure; you are responsible for what is done with your account."]],
  ["Your content", ["You keep the rights to your photographs and text. You give us permission to store, resize, translate, tag and display them as needed to run StoryMap, including on public photo pages for photos that aren't private.", "Upload only work you have the right to share. No unlawful, hateful or sexually explicit material, and no photos that invade someone's privacy."]],
  ["Other people's photos", ["Photographs on StoryMap belong to their photographers. Don't copy, sell or reuse them without the owner's permission. To report a photo, use the report button on its card or write to us."]],
  ["Locations and safety", ["Coordinates, light times, routes, access, parking, drone notes and AI suggestions can be wrong or out of date. Check local law, permits and conditions yourself, respect private property, and take responsibility for your own safety."]],
  ["Ending your use", ["You can delete photos, or your whole account, at any time from Account & settings. We may hide content or suspend accounts that break these terms."]],
  ["Liability", ["StoryMap is provided as is, without warranties. As far as the law allows, we are not liable for indirect or consequential loss from using it. Nothing here limits rights you have that the law does not let us limit."]],
  ["Changes", ["We may update these terms; the date above shows the latest version. Continuing to use StoryMap means you accept the current terms."]],
];

export default function TermsPage() {
  return (
    <main className="min-h-dvh bg-neutral-950 text-neutral-200">
      <article className="mx-auto max-w-2xl px-5 py-12">
        <Link href="/" className="text-xs font-black tracking-[0.25em] text-white">
          STORY<span className="text-amber-300">MAP</span>
        </Link>
        <h1 className="mt-6 text-3xl font-semibold text-white">Terms of Service</h1>
        <p className="mt-1 text-sm text-neutral-500">Last updated 24 December 2026</p>
        <div className="mt-8 space-y-7 text-[15px] leading-relaxed">
          {SECTIONS.map(([title, paras]) => (
            <section key={title}>
              <h2 className="mb-2 text-lg font-semibold text-white">{title}</h2>
              {paras.map((p) => (
                <p key={p} className="mb-2">{p}</p>
              ))}
            </section>
          ))}
        </div>
      </article>
      <SiteFooter />
    </main>
  );
}
