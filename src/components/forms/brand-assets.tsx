"use client";
import Image from "next/image";
import { toast } from "sonner";
export function BrandAsset({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      {label}
      <div className="brand-asset-input">
        {value && <Image src={value} width={42} height={42} unoptimized alt={`${label} preview`} />}
        <input
          type="file"
          accept="image/png,image/jpeg"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 200000 || !["image/png", "image/jpeg"].includes(file.type)) {
              toast.error("Choose a PNG or JPEG under 200 KB");
              e.target.value = "";
              return;
            }
            const reader = new FileReader();
            reader.onload = () => onChange(String(reader.result));
            reader.readAsDataURL(file);
          }}
        />
      </div>
      {value && (
        <button className="text-link" type="button" onClick={() => onChange("")}>
          Restore default
        </button>
      )}
      <small className="field-help">PNG or JPEG · Under 200 KB</small>
    </label>
  );
}
