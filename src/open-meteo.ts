// WMO Weather Code → Deutsche Beschreibung + Emoji
const WMO_CODES: Record<number, { label: string; emoji: string }> = {
  0:  { label: "Klarer Himmel",          emoji: "☀️" },
  1:  { label: "Überwiegend klar",        emoji: "🌤️" },
  2:  { label: "Teilweise bewölkt",       emoji: "⛅" },
  3:  { label: "Bedeckt",                 emoji: "☁️" },
  45: { label: "Nebel",                   emoji: "🌫️" },
  48: { label: "Reifnebel",               emoji: "🌫️" },
  51: { label: "Leichter Nieselregen",    emoji: "🌦️" },
  53: { label: "Nieselregen",             emoji: "🌦️" },
  55: { label: "Starker Nieselregen",     emoji: "🌧️" },
  61: { label: "Leichter Regen",          emoji: "🌧️" },
  63: { label: "Regen",                   emoji: "🌧️" },
  65: { label: "Starker Regen",           emoji: "🌧️" },
  71: { label: "Leichter Schneefall",     emoji: "🌨️" },
  73: { label: "Schneefall",              emoji: "❄️" },
  75: { label: "Starker Schneefall",      emoji: "❄️" },
  77: { label: "Schneekörner",            emoji: "🌨️" },
  80: { label: "Leichte Regenschauer",    emoji: "🌦️" },
  81: { label: "Regenschauer",            emoji: "🌧️" },
  82: { label: "Starke Regenschauer",     emoji: "⛈️" },
  85: { label: "Leichte Schneeschauer",   emoji: "🌨️" },
  86: { label: "Starke Schneeschauer",    emoji: "❄️" },
  95: { label: "Gewitter",                emoji: "⛈️" },
  96: { label: "Gewitter mit Hagel",      emoji: "⛈️" },
  99: { label: "Gewitter mit starkem Hagel", emoji: "⛈️" },
};

export function describeWeatherCode(code: number): string {
  const entry = WMO_CODES[code];
  if (!entry) return `Unbekannt (Code ${code})`;
  return `${entry.emoji} ${entry.label}`;
}

export interface GeoResult {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

/** Resolve city name → coordinates via Open-Meteo Geocoding */
export async function geocode(city: string): Promise<GeoResult> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=de&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Geocoding error: ${res.status}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await res.json() as any;
  const r = data.results?.[0];
  if (!r) throw new Error(`Ort nicht gefunden: "${city}"`);
  return {
    name: r.name,
    country: r.country,
    latitude: r.latitude,
    longitude: r.longitude,
    timezone: r.timezone ?? "Europe/Berlin",
  };
}

export interface CurrentWeather {
  location: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  windDirection: string;
  condition: string;
  isDay: boolean;
}

export interface DailyForecast {
  date: string;
  weekday: string;
  tempMin: number;
  tempMax: number;
  condition: string;
  precipitationSum: number;
  precipitationProbability: number;
  windSpeedMax: number;
  sunrise: string;
  sunset: string;
}

export interface HourlyEntry {
  time: string;
  temperature: number;
  condition: string;
  precipitationProbability: number;
  windSpeed: number;
}

const WEEKDAYS = ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"];
const WIND_DIRS = ["N","NO","O","SO","S","SW","W","NW"];

function windDegToDir(deg: number): string {
  return WIND_DIRS[Math.round(deg / 45) % 8];
}

function formatTime(iso: string): string {
  // "2026-02-19T14:00" → "14:00"
  return iso.split("T")[1]?.slice(0, 5) ?? iso;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.`;
}

/** Get current weather + today's hourly overview */
export async function getCurrentWeather(
  lat: number,
  lng: number,
  timezone: string,
  locationName: string,
): Promise<{ current: CurrentWeather; todayHourly: HourlyEntry[] }> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    timezone,
    current: [
      "temperature_2m",
      "apparent_temperature",
      "relative_humidity_2m",
      "wind_speed_10m",
      "wind_direction_10m",
      "weather_code",
      "is_day",
    ].join(","),
    hourly: [
      "temperature_2m",
      "weather_code",
      "precipitation_probability",
      "wind_speed_10m",
    ].join(","),
    forecast_days: "1",
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Weather API error: ${res.status}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = await res.json() as any;
  const c = d.current;

  const current: CurrentWeather = {
    location: locationName,
    temperature: Math.round(c.temperature_2m),
    feelsLike: Math.round(c.apparent_temperature),
    humidity: c.relative_humidity_2m,
    windSpeed: Math.round(c.wind_speed_10m),
    windDirection: windDegToDir(c.wind_direction_10m),
    condition: describeWeatherCode(c.weather_code),
    isDay: c.is_day === 1,
  };

  const todayHourly: HourlyEntry[] = (d.hourly.time as string[]).map((t, i) => ({
    time: formatTime(t),
    temperature: Math.round(d.hourly.temperature_2m[i]),
    condition: describeWeatherCode(d.hourly.weather_code[i]),
    precipitationProbability: d.hourly.precipitation_probability[i] ?? 0,
    windSpeed: Math.round(d.hourly.wind_speed_10m[i]),
  }));

  return { current, todayHourly };
}

/** Get multi-day daily forecast */
export async function getDailyForecast(
  lat: number,
  lng: number,
  timezone: string,
  days: number,
): Promise<DailyForecast[]> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    timezone,
    daily: [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_sum",
      "precipitation_probability_max",
      "wind_speed_10m_max",
      "sunrise",
      "sunset",
    ].join(","),
    forecast_days: String(days),
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Weather API error: ${res.status}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = await res.json() as any;

  return (d.daily.time as string[]).map((date, i) => ({
    date: formatDate(date),
    weekday: WEEKDAYS[new Date(date).getDay()],
    tempMin: Math.round(d.daily.temperature_2m_min[i]),
    tempMax: Math.round(d.daily.temperature_2m_max[i]),
    condition: describeWeatherCode(d.daily.weather_code[i]),
    precipitationSum: d.daily.precipitation_sum[i] ?? 0,
    precipitationProbability: d.daily.precipitation_probability_max[i] ?? 0,
    windSpeedMax: Math.round(d.daily.wind_speed_10m_max[i]),
    sunrise: formatTime(d.daily.sunrise[i]),
    sunset: formatTime(d.daily.sunset[i]),
  }));
}
