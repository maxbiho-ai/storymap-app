/** The strict JSON the model returns, and the request / response of POST /api/itinerary/parse */
import type { BestPhotoTime, StopCategory } from "@/lib/trip";

export type { BestPhotoTime, StopCategory };

export interface ParsedStop {
  order: number;
  name: string;
  /** Clean query for geocoding, e.g. "N Seoul Tower, Seoul, South Korea" */
  local_or_english_query: string;
  city: string;
  country: string;
  approx_lat: number;
  approx_lng: number;
  category: StopCategory;
  is_photo_spot: boolean;
  is_ai_suggested_bonus: boolean;
  best_time: BestPhotoTime;
  photo_tip: string;
  notes: string;
}

export interface ParsedDay {
  day_number: number;
  title: string;
  summary: string;
  stops: ParsedStop[];
}

export interface ParsedItinerary {
  trip_title: string;
  destination_country: string;
  primary_region: string;
  days: ParsedDay[];
}

export interface ParseRequest {
  rawText: string;
  enrichPhotoSpots: boolean;
}

export const MAX_RAW_TEXT = 25_000;
export const MAX_IMPORT_DAYS = 30;
export const MAX_IMPORT_STOPS = 200;

export const CATEGORIES: readonly StopCategory[] = ["photo_viewpoint", "landmark", "nature", "neighborhood", "museum_culture", "food_market", "lodging", "transit"];
export const BEST_TIMES: readonly BestPhotoTime[] = ["sunrise", "morning", "golden_hour", "sunset", "blue_hour", "night", "anytime"];

export const BEST_TIME_META: Record<BestPhotoTime, { label: string; icon: string }> = {
  sunrise: { label: "Sunrise", icon: "🌅" },
  morning: { label: "Morning", icon: "🌤️" },
  golden_hour: { label: "Golden Hour", icon: "✨" },
  sunset: { label: "Sunset", icon: "🌇" },
  blue_hour: { label: "Blue Hour", icon: "🌆" },
  night: { label: "Night", icon: "🌙" },
  anytime: { label: "Daytime", icon: "☀️" },
};

export const CATEGORY_LABEL: Record<StopCategory, string> = {
  photo_viewpoint: "Viewpoint",
  landmark: "Landmark",
  nature: "Nature",
  neighborhood: "Neighborhood",
  museum_culture: "Museum / Culture",
  food_market: "Food / Market",
  lodging: "Lodging",
  transit: "Transit",
};
