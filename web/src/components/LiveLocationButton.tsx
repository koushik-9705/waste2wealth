import { useState } from "react";
import { detectLiveLocation, type LiveLocationResult } from "../lib/location";
import { Icon } from "./Icon";

interface Props {
  label?: string;
  active?: boolean;
  onLocated: (result: LiveLocationResult) => void;
  onError?: (message: string) => void;
}

/** Button that requests browser GPS permission, reverse-geocodes, and fills location fields. */
export function LiveLocationButton({ label = "Use live location", active = false, onLocated, onError }: Props) {
  const [locating, setLocating] = useState(false);

  const handleClick = async () => {
    setLocating(true);
    try {
      const res = await detectLiveLocation();
      onLocated(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not detect your location.";
      onError?.(msg);
    } finally {
      setLocating(false);
    }
  };

  return (
    <button
      type="button"
      className={`btn btn-sm ${active ? "btn-soft" : "btn-outline"}`}
      disabled={locating}
      onClick={handleClick}
    >
      <Icon name="pin" size={14} />
      {locating ? "Detecting…" : active ? "Live location set" : label}
    </button>
  );
}
