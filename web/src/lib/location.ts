export interface LiveLocationResult {
  latitude: string;
  longitude: string;
  label: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Your browser does not support location access."));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (err) => {
      if (err.code === err.PERMISSION_DENIED) {
        reject(new Error("Location permission was denied. Allow location access in your browser's address bar and try again."));
      } else if (err.code === err.TIMEOUT) {
        reject(new Error("Timed out waiting for GPS signal. Please try again or enter your location manually."));
      } else {
        reject(new Error("Could not detect your current location. Check device location services."));
      }
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  });
}

async function reverseGeocode(lat: number, lon: number): Promise<Omit<LiveLocationResult, "latitude" | "longitude"> | null> {
  // Primary: OpenStreetMap Nominatim (free, CORS-enabled)
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&addressdetails=1`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      const data = await res.json();
      const a = data?.address ?? {};
      const locality = a.village || a.town || a.suburb || a.neighbourhood || a.city_district || "";
      const city = a.city || a.state_district || a.county || a.town || a.village || "";
      const state = a.state || "";
      const pincode = typeof a.postcode === "string" && /^\d{6}$/.test(a.postcode.trim()) ? a.postcode.trim() : undefined;
      const parts = [locality, city, state].filter((p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx);
      const label = parts.join(", ") || (typeof data?.display_name === "string" ? data.display_name.split(",").slice(0, 3).join(",").trim() : "");
      if (label) {
        return {
          label: label.slice(0, 200),
          address: [a.road, locality].filter(Boolean).join(", ") || undefined,
          city: city || undefined,
          state: state || undefined,
          pincode,
        };
      }
    }
  } catch {
    // Fall through to secondary geocoder
  }

  // Fallback: BigDataCloud free client reverse-geocode
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
    );
    if (res.ok) {
      const data = await res.json();
      const city = data.city || data.locality || "";
      const state = data.principalSubdivision || "";
      const parts = [data.locality, city, state].filter((p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx);
      const label = parts.join(", ");
      if (label) {
        return {
          label: label.slice(0, 200),
          city: city || undefined,
          state: state || undefined,
          pincode: typeof data.postcode === "string" && /^\d{6}$/.test(data.postcode.trim()) ? data.postcode.trim() : undefined,
        };
      }
    }
  } catch {
    // Fall through to coordinate label
  }

  return null;
}

/** Request browser geolocation and reverse-geocode it into a readable place name. */
export async function detectLiveLocation(): Promise<LiveLocationResult> {
  const pos = await getPosition();
  const latNum = pos.coords.latitude;
  const lonNum = pos.coords.longitude;
  const latitude = latNum.toFixed(6);
  const longitude = lonNum.toFixed(6);

  const geo = await reverseGeocode(latNum, lonNum);
  if (geo) {
    return { latitude, longitude, ...geo };
  }
  return {
    latitude,
    longitude,
    label: `GPS ${latNum.toFixed(4)}, ${lonNum.toFixed(4)}`,
  };
}
