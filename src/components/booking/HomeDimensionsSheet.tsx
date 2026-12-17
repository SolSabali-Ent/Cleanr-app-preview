import { useEffect, useMemo, useState } from "react";
import BottomSheet, { type Snap } from "../ui/BottomSheet";
import { Button } from "../ui/Button";

type DimensionsValue = {
  bedrooms: string;
  bathrooms: string;
  sqft: string;
};

type FieldKey = keyof DimensionsValue;

type HomeDimensionsSheetProps = {
  open: boolean;
  onClose: () => void;
  value: DimensionsValue;
  onApply: (value: DimensionsValue) => void;
};

const BEDROOM_OPTIONS = [
  { value: "0", label: "0 BD" },
  { value: "1", label: "1 BD" },
  { value: "2", label: "2 BD" },
  { value: "3", label: "3 BD" },
  { value: "4", label: "4 BD" },
  { value: "5", label: "5 BD" },
  { value: "6+", label: "6+ BD" },
];

const BATHROOM_OPTIONS = [
  { value: "1", label: "1 BA" },
  { value: "1.5", label: "1.5 BA" },
  { value: "2", label: "2 BA" },
  { value: "2.5", label: "2.5 BA" },
  { value: "3", label: "3 BA" },
  { value: "3.5", label: "3.5 BA" },
  { value: "4", label: "4 BA" },
  { value: "4.5", label: "4.5 BA" },
  { value: "5+", label: "5+ BA" },
];

const SQFT_OPTIONS = [
  { value: "<500", label: "<500 sqft" },
  { value: "500-1000", label: "500–1000 sqft" },
  { value: "1000-1500", label: "1000–1500 sqft" },
  { value: "1500-2000", label: "1500–2000 sqft" },
  { value: "2000-2500", label: "2000–2500 sqft" },
  { value: "2500-3000", label: "2500–3000 sqft" },
  { value: "3000-3500", label: "3000–3500 sqft" },
  { value: "3500-4000", label: "3500–4000 sqft" },
  { value: "4000-4500", label: "4000–4500 sqft" },
  { value: "4500-5000", label: "4500–5000 sqft" },
  { value: "5000+", label: "5000+ sqft" },
];

const OPTIONS: Record<FieldKey, { value: string; label: string }[]> = {
  bedrooms: BEDROOM_OPTIONS,
  bathrooms: BATHROOM_OPTIONS,
  sqft: SQFT_OPTIONS,
};

export default function HomeDimensionsSheet({
  open,
  onClose,
  value,
  onApply,
}: HomeDimensionsSheetProps) {
  const [snap, setSnap] = useState<Snap>("medium");
  const [draft, setDraft] = useState<DimensionsValue>(value);
  const { bedrooms, bathrooms, sqft } = value;

  useEffect(() => {
    if (!open) return;
    setDraft({ bedrooms, bathrooms, sqft });
    setSnap("medium");
  }, [open, bedrooms, bathrooms, sqft]);

  const hasAllValues = useMemo(
    () => Boolean(draft.bedrooms && draft.bathrooms && draft.sqft),
    [draft.bedrooms, draft.bathrooms, draft.sqft]
  );

  const estimatedStart = useMemo(() => {
    const bd = Number.parseFloat(draft.bedrooms || "1");
    const ba = Number.parseFloat(draft.bathrooms) || 1;
    const sqftBase =
      draft.sqft === "<500"
        ? 0.9
        : draft.sqft === "500-1000"
          ? 1
          : draft.sqft === "1000-1500"
            ? 1.08
            : draft.sqft === "1500-2000"
              ? 1.18
              : draft.sqft === "2000-2500"
                ? 1.3
                : 1.45;
    const estimate = Math.round((89 + bd * 14 + ba * 11) * sqftBase);
    return Number.isFinite(estimate) ? estimate : 99;
  }, [draft.bedrooms, draft.bathrooms, draft.sqft]);

  const apply = () => {
    if (!hasAllValues) return;
    onApply(draft);
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snap={snap}
      setSnap={setSnap}
      title="Home Dimensions"
      subtitle="Select the size of your space to generate accurate quotes."
    >
      <div className="space-y-3">
        {(["bedrooms", "bathrooms", "sqft"] as FieldKey[]).map((field) => (
          <label key={field} className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-slate-200 px-4">
            <span className="dimension-label">{field === "bedrooms" ? "Bedrooms" : field === "bathrooms" ? "Bathrooms" : "Square footage"}</span>
            <select
              className="min-h-[48px] max-w-[58%] bg-transparent text-right text-base font-semibold text-slate-900 focus-visible:outline-blue-600"
              value={draft[field]}
              onChange={(event) => {
                const selectedValue = event.currentTarget.value;
                setDraft(previous => ({ ...previous, [field]: selectedValue }));
              }}
            >
              <option value="" disabled>Select</option>
              {OPTIONS[field].map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        ))}
      </div>

      <div className="estimate-text">
        Estimated starting at ${hasAllValues ? estimatedStart : "—"}
      </div>

      <Button type="button" onClick={apply} disabled={!hasAllValues} variant="primaryBlue" size="lg" fullWidth>
        Apply
      </Button>
    </BottomSheet>
  );
}

