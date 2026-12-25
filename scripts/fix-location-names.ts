/**
 * One-off cleanup of public location names (and the 3 Iceland photos pinned in Indonesia).
 *
 *   npx tsx --conditions=react-server scripts/fix-location-names.ts            # preview only, writes location-fix-preview.csv
 *   npx tsx --conditions=react-server scripts/fix-location-names.ts --apply    # writes to Supabase, after saving a backup
 *
 * The raw folder path is kept in the owner-only source_folder column (filled only when empty).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { countryAt, loadCountryPolygons } from "./lib/places";

/** The 3 "img moti" photos (Mapbox most likely matched Moti island, Indonesia). Positions are by eye, not from GPS. */
const ICELAND: Record<string, Record<string, unknown>> = {
  // glacier tongue and glacier lagoon: Sólheimajökull
  "2351a79c-4baf-4383-b4e4-65cf88e25546": { location_name: "Sólheimajökull Glacier, Iceland", latitude: 63.5304, longitude: -19.3696 },
  "9cadc717-ee2d-4857-abfd-0ed8cf0fc10b": { location_name: "Sólheimajökull Glacier, Iceland", latitude: 63.5304, longitude: -19.3696 },
  // icy road, place unknown: hidden from the public (is_private) until its owner places it; the pin is only a stand-in
  "4aaebfd6-d893-4755-ae91-736320562575": { location_name: "Iceland", latitude: 64.9631, longitude: -19.0208, is_private: true },
};

const SLOVAKIA = /^(Spiš Castle|Popard night|Strbske Pleso|Hrebienok|Oravsky Hrad|Vrbické pleso|Suchá Belá|Tomášovský výhľad|Liptovská Teplá|Banská Bystrica|Vlkolinec|Lučanský waterfall)/;

/** Exact replacements */
const EXACT: Record<string, string> = {
  "sunset at Danube Promenade, Budapest, Hungary": "Danube Promenade, Budapest, Hungary",
  "sunrise from Fishermens bastion, Budapest, Hungary": "Fisherman’s Bastion, Budapest, Hungary",
  "night foggy Erzsébet Bridge, Budapest, Hungary": "Erzsébet Bridge, Budapest, Hungary",
  "on road to Murchison falls national park, Uganda": "Murchison Falls National Park, Uganda",
  "Building form Wonhyo Bridge": "Wonhyo Bridge, Seoul, South Korea",
  "Building form Wonhyo Bridge, South Korea": "Wonhyo Bridge, Seoul, South Korea",
  "UltraIceland": "Iceland",
  "day 13 - 4.06, Iceland": "Iceland",
  "ilan, Iceland": "Iceland",
  "zamir, Iceland": "Iceland",
  "we, Georgia": "Georgia",
  "friends from my camera, Georgia": "Georgia",
  "friends, Budapest, Hungary": "Budapest, Hungary",
  "jpeg, Bulgaria": "Bulgaria",
  "Romania aircrafts, Romania": "Romania",
  "Romania, Romania": "Romania",
  "Masai Mara, Kenya, Kenya": "Masai Mara, Kenya",
  "Porto Timoni beach, Portugal": "Porto Timoni Beach, Corfu, Greece",
  "Popard night, Krakow, Poland": "Poprad, Slovakia",
  "Strbske Pleso – Popradske Pleso, Krakow, Poland": "Štrbské Pleso, Slovakia",
  "road to Slovakia, Tatra Mountains, Slovakia": "Tatra Mountains, Slovakia",
  "Kakheti, ужин у Ромео, sunset, Georgia": "Kakheti, Georgia",
  "מטוסים בשמים, Vienna, Austria": "Vienna, Austria",
  "eagles - עיט, Kenya": "Kenya",
  "vultures - נשר, Kenya": "Kenya",
  "Wilanów - zespół kościelny parafii pw. św. Anny, Warsaw, Poland": "St. Anne's Church, Wilanów, Warsaw, Poland",
  "Salamon Tower (Lower Castle), Budapest, Hungary": "Salamon Tower, Visegrád, Hungary",
  "Visegrád Fellegvár - Castle - Citadel, Budapest, Hungary": "Visegrád Citadel, Hungary",
  "sunset on The Fisherman & Ferryman Statues at Balatonfüred, Budapest, Hungary": "Balatonfüred, Hungary",
  "Tihany, Lake Balaton, Budapest, Hungary": "Tihany, Lake Balaton, Hungary",
  "Monument to the heroic defenders of Leningrad, N 47, Russia": "Monument to the Heroic Defenders of Leningrad, Saint Petersburg, Russia",
  "Barndenburg Gate night, Berlin": "Brandenburg Gate, Berlin, Germany",
  "Barndenburg Gate, Berlin": "Brandenburg Gate, Berlin, Germany",
  "Sea views": "North Sea",
  "Sea views, sunrise": "North Sea",
  "Sea views, sunset": "North Sea",
  "Sea views, Southampton port": "Southampton, United Kingdom",
  "from Bergen sunset, Norway": "Bergen coast, Norway",
  "islands to Bergen, Norway": "Bergen coast, Norway",
  "Nordfjord, Innvikfjorden to Olden, sunrise": "Nordfjord, Norway",
  "Innvikfjorden to Stavanger, sunset": "Western coast, Norway",
  "sunrise": "Frankfurt am Main, Germany",
  "sunset": "Frankfurt am Main, Germany",
  "night": "Frankfurt am Main, Germany",
  "night city": "Frankfurt am Main, Germany",
  "from the fifth floor": "Frankfurt am Main, Germany",
  "Alte Brücke to Cathedral, Domplatz": "Alte Brücke, Frankfurt am Main, Germany",
  "Eschenheimer Turm to MAIN TOWER": "Eschenheimer Turm, Frankfurt am Main, Germany",
  "Mainz Hauptbahnhof to Frankfurt": "Mainz, Germany",
  "Untermainbrücke to MyZeil": "Untermainbrücke, Frankfurt am Main, Germany",
  "to Börse Frankfurt area": "Börse, Frankfurt am Main, Germany",
  "Alte Oper area": "Alte Oper, Frankfurt am Main, Germany",
  "Willy-Brandt-Platz area": "Willy-Brandt-Platz, Frankfurt am Main, Germany",
  "area The Royal Castle, Warsaw, Poland": "The Royal Castle, Warsaw, Poland",
  "The Royal Castle area, morning, Warsaw, Poland": "The Royal Castle, Warsaw, Poland",
  "Palace of Culture and Science area, Warsaw, Poland": "Palace of Culture and Science, Warsaw, Poland",
  "Planespotting Spot - invert, Greece": "Planespotting Spot, Greece",
  "airplans sunset, Greece": "Greece",
  "Cais da Ribeira de Gaia, Miradouro da Serra do Pilar - epic photos, Portugal": "Miradouro da Serra do Pilar, Porto, Portugal",
  "from Erzsébet Bridge to ROOMbach Hotel, Budapest, Hungary": "Erzsébet Bridge, Budapest, Hungary",
  "foggy sunrise from Margit Bridge on Parliament, Budapest, Hungary": "Margit Bridge, Budapest, Hungary",
  "night at Parliament viewpoint, Széchenyi Chain Bridge, Budapest, Hungary": "Széchenyi Chain Bridge, Budapest, Hungary",
  "through the Jewish quarter to the Central Market Hall, Budapest, Hungary": "Jewish Quarter, Budapest, Hungary",
  "sunrise at Lungolago Clusane on Lake Iseo": "Clusane, Lake Iseo, Italy",
  "sunrise from Borjomi Cable Car Upper Station, Georgia": "Borjomi Cable Car, Georgia",
  "road to St.Jakobs-Kirche (ST Ulrich), not Seceda, Sassolungo": "St. Jakob Church, Val Gardena, Italy",
  "Seiser Alm - Alpe di Siusi, Schlern, sunset": "Seiser Alm (Alpe di Siusi), Italy",
  "Seiser Alm - Alpe di Suisi, sunrise": "Seiser Alm (Alpe di Siusi), Italy",
  "Transfăgărășan - Balea Waterfall trail, Romania": "Bâlea Waterfall, Transfăgărășan, Romania",
  "Transfăgărășan - Le Lac Balea, Romania": "Bâlea Lake, Transfăgărășan, Romania",
  "Hyeopjae Beach, white": "Hyeopjae Beach, South Korea",
  "Hyeopjae Beach, white, South Korea": "Hyeopjae Beach, South Korea",
  "Yarkon Park, Tel Aviv, 6902045, Israel": "Yarkon Park, Tel Aviv, Israel",
  "Namsan, Seoul, 04630, South Korea": "Namsan, Seoul, South Korea",
  "Seoul Plaza Shopping Center, Seoul, 04525, South Korea": "Seoul Plaza, South Korea",
  "Martvili Canyon, 3100, Georgia": "Martvili Canyon, Georgia",
  "Sanctuary of Peninha, 2705-283 Colares, Portugal": "Sanctuary of Peninha, Colares, Portugal",
  "São Pedro Velho (1077 m) - foggy morning, Portugal": "São Pedro Velho, Portugal",
  "Piatra Soimilor - Falconstone trail, Romania": "Piatra Șoimilor Trail, Romania",
  "Bolhão - Chapel of Souls, Portugal": "Chapel of Souls, Porto, Portugal",
  "Jardim do Morro, Ponte Luís I - sunset, Portugal": "Jardim do Morro, Porto, Portugal",
  "Baneheia, 3. Stampe Kristiansand": "Baneheia, Kristiansand, Norway",
  "View point Lake - Izvorul Muntelui, Romania": "Izvorul Muntelui Lake, Romania",
};

/** Wildlife subfolder names used as places ("hipops, Kenya") */
const ANIMAL = /^(?:(?:sunrise|sunset|morning|evening)\s+)?(?:animals|baby jackals|birds|buffalos?|cheetah|common eland|cubs|elephants|giraffe?s?|hipo|hipops|hyenas?|hypo|leopard|lion|lions|liones|lioness|lionesses|little bird|marabou|mongoose|rhinoceros|serval|topi|vultures?|zebras|landscape)\b[^,]*, (Kenya|Uganda)$/i;

const TIME = "(?:foggy |rain )?(?:sunrise|sunset|night|morning)(?: \\d)?";

function proposed(old: string, lat: number, lng: number): string {
  if (EXACT[old]) return EXACT[old];
  if (SLOVAKIA.test(old)) return old.replace(/ night(?=,)/, "").replace(/, Krakow, Poland$/, ", Slovakia");
  const animal = ANIMAL.exec(old);
  if (animal) return lat > -1.8 && lat < -1.0 && lng > 34.7 && lng < 35.7 ? "Masai Mara, Kenya" : animal[1];

  let s = old
    .replace(/^(Zakopane|Sanktuarium Matki Bożej Fatimskiej w Zakopanem)([^,]*), Krakow, Poland$/, "$1$2, Poland")
    .replace(/^(Morskie Oko)\u200f?, Krakow, Poland$/, "$1, Poland")
    .replace(/^(Chocholow|EnergyLandia|The water dam at Łączany|Dolina Strążyska & Siklawica Waterfall), Krakow, Poland$/, "$1, Poland")
    .replace(new RegExp(`\\s*\\(${TIME}\\)`, "i"), "")
    .replace(new RegExp(`(?:\\s+-\\s+|,\\s*|\\s+)(?:at )?${TIME}(?=,|$)`, "gi"), "")
    .replace(new RegExp(`^${TIME}\\s+(?:walk (?:to )?|from )?`, "i"), "")
    .replace(/^(?:on road to|road to|train to|to)\s+/i, "")
    .replace(/,\s*reflection(?=,|$)/i, "")
    .replace(/\s*\(observatory\)/i, "");
  if (s === old) return old;
  s = s.charAt(0).toUpperCase() + s.slice(1);
  const country = countryAt(lat, lng);
  const known = /(Poland|Slovakia|Germany|Italy|Norway|Georgia|Czechia|Portugal|Hungary|Romania|Greece|Uganda|Kenya|Bulgaria|Austria|Iceland|Russia|Cyprus|South Korea)$/;
  return country && !known.test(s) ? `${s}, ${country}` : s;
}

interface Row { id: string; location_name: string | null; title: string | null; latitude: number; longitude: number; country: string | null; gps_source: string | null; is_manual_location: boolean | null; is_private: boolean; taken_tz: string | null; tags: string[] | null; source_key: string | null; source_folder: string | null }

async function main() {
  const apply = process.argv.includes("--apply");
  const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z]/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  loadCountryPolygons();

  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("photos").select("id, location_name, title, latitude, longitude, country, gps_source, is_manual_location, is_private, taken_tz, tags, source_key, source_folder").order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }

  const plan: { row: Row; patch: Record<string, unknown> }[] = [];
  for (const row of rows) {
    const patch: Record<string, unknown> = {};
    const old = row.location_name;
    const fix = ICELAND[row.id];
    if (fix && row.latitude < 1) {
      Object.assign(patch, fix, { country: "Iceland", gps_source: "manual", is_manual_location: true, taken_tz: "Atlantic/Reykjavik" });
    } else if (old) {
      const next = proposed(old, row.latitude, row.longitude);
      if (next !== old) patch.location_name = next;
    }
    if (patch.location_name && old) {
      // a title that is just the folder label ("Cape Roca - sunset") follows the new name
      if (row.title && (old === row.title || old.startsWith(`${row.title},`))) patch.title = String(patch.location_name).split(",")[0];
      if (!row.source_folder) patch.source_folder = row.source_key?.includes("/") ? row.source_key.replace(/\/[^/]*$/, "") : old;
    }
    if (row.tags?.includes("ultraiceland")) patch.tags = row.tags.filter((t) => t !== "ultraiceland");
    if (Object.keys(patch).length) plan.push({ row, patch });
  }

  const csv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const groups = new Map<string, number>();
  for (const { row, patch } of plan) {
    if (!patch.location_name) continue;
    const k = [row.location_name, patch.location_name].map(csv).join(",");
    groups.set(k, (groups.get(k) ?? 0) + 1);
  }
  writeFileSync("location-fix-preview.csv", "\uFEFFold_name,new_name,photos\n" + [...groups].sort().map(([k, n]) => `${k},${n}`).join("\n"));
  console.log(`${rows.length} photos scanned; ${plan.length} would change; ${groups.size} distinct renames; ${plan.filter((p) => p.patch.title).length} titles; ${plan.filter((p) => p.patch.tags).length} tag removals`);
  for (const { row, patch } of plan.filter((p) => ICELAND[p.row.id])) console.log(row.id.slice(0, 8), row.latitude, row.longitude, "->", JSON.stringify(patch));
  if (!apply) return console.log("Preview only: nothing written. See location-fix-preview.csv");

  const backup = `location-fix-backup-${Date.now()}.json`;
  writeFileSync(backup, JSON.stringify(plan.map(({ row, patch }) => ({ id: row.id, before: Object.fromEntries(Object.keys(patch).map((k) => [k, row[k as keyof Row]])) })), null, 1));
  let ok = 0;
  for (const { row, patch } of plan) {
    const { error } = await db.from("photos").update(patch).eq("id", row.id);
    if (error) console.error(row.id, error.message);
    else ok++;
  }
  console.log(`Applied ${ok}/${plan.length}. Old values saved to ${backup}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
