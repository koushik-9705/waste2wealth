import { useState } from "react";
import { Icon } from "./Icon";

interface Props {
  phone: string | null | undefined;
  label?: string;
  contactName?: string | null;
  whatsappText?: string;
  emptyText?: string;
}

function normalizeDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  // Default 10-digit Indian mobile numbers to +91 for WhatsApp deep links.
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/** Displays a phone number with one-click Call, WhatsApp chat, and Copy buttons. */
export function PhoneActions({
  phone,
  label = "Call",
  contactName,
  whatsappText,
  emptyText = "Phone number not added yet.",
}: Props) {
  const [copied, setCopied] = useState(false);
  const cleaned = phone?.trim();
  if (!cleaned) {
    return <span className="muted small">{emptyText}</span>;
  }

  const digits = normalizeDigits(cleaned);
  const waHref = digits
    ? `https://wa.me/${digits}${whatsappText ? `?text=${encodeURIComponent(whatsappText)}` : ""}`
    : null;

  return (
    <div className="actions" style={{ flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <span className="small">
        {contactName ? <strong>{contactName}: </strong> : null}
        <a href={`tel:${cleaned}`} style={{ fontWeight: 600 }}>
          {cleaned}
        </a>
      </span>
      <a href={`tel:${cleaned}`} className="btn btn-primary btn-sm">
        <Icon name="phone" size={14} /> {label}
      </a>
      {waHref && (
        <a href={waHref} target="_blank" rel="noreferrer" className="btn btn-soft btn-sm">
          WhatsApp ↗
        </a>
      )}
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(cleaned);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            // Clipboard may be blocked in non-HTTPS contexts; tel: link still works.
          }
        }}
      >
        {copied ? "Copied!" : "Copy"}
      </button>
    </div>
  );
}
