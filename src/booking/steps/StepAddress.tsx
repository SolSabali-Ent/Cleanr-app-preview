import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { CheckCircle2, MapPin } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { supabase } from "../../lib/supabase";
import { listMyServiceAddressesForBooking, type BookingServiceAddress } from "../../lib/customerServiceAddressApi";
import { getCustomerActivationStatus } from "@/lib/customerActivation";
import { listMarketplaceProvidersForZip } from "@/lib/providerPresence";
import { useBooking } from "../bookingStore";

interface StepAddressProps { onNext: () => void; onBack: () => void; }

type GeocodeResponse = {
  verified?: boolean;
  formatted?: string;
  street?: string;
  unit?: string | null;
  city?: string;
  state?: string;
  zip?: string;
  lat?: number;
  lng?: number;
  error?: string;
};

type AddressSuggestion = {
  placeId: string;
  label: string;
  mainText: string;
  secondaryText: string;
};

type AddressSuggestionResponse = {
  configured?: boolean;
  suggestions?: AddressSuggestion[];
  error?: string;
};

type AddressDetailsResponse = {
  configured?: boolean;
  formatted?: string;
  street?: string;
  city?: string;
  state?: string;
  zip?: string;
  lat?: number | null;
  lng?: number | null;
  error?: string;
};

export function StepAddress({ onNext }: StepAddressProps) {
  const { state, update, relationship } = useBooking();
  const [street, setStreet] = useState(state.serviceAddress.street);
  const [unit, setUnit] = useState(state.serviceAddress.unit);
  const [city, setCity] = useState(state.serviceAddress.city || "");
  const [region, setRegion] = useState(state.serviceAddress.state || "GA");
  const [zip, setZip] = useState(state.serviceAddress.zip || state.zipcode || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<BookingServiceAddress[]>([]);
  const [savedLoading, setSavedLoading] = useState(true);
  const [showManualForm, setShowManualForm] = useState(Boolean(state.serviceAddress.street));
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [autocompleteConfigured, setAutocompleteConfigured] = useState(true);
  const [suggestionStatus, setSuggestionStatus] = useState<"idle" | "empty" | "unavailable">("idle");
  const [choosingSuggestion, setChoosingSuggestion] = useState(false);
  const [selectedSuggestionStreet, setSelectedSuggestionStreet] = useState<string | null>(null);

  useEffect(() => {
    const normalizedZip = zip.trim().slice(0, 5);
    if (!/^\d{5}$/.test(normalizedZip) || city.trim()) return;
    let active = true;
    void supabase.rpc("validate_service_zip", { p_zip: normalizedZip }).then(({ data, error }) => {
      if (!active || error || !data || typeof data.city !== "string") return;
      setCity(current => current.trim() ? current : data.city);
    });
    return () => { active = false; };
  }, [zip, city]);

  useEffect(() => {
    let active = true;
    setSavedLoading(true);
    void listMyServiceAddressesForBooking(state.zipcode)
      .then((rows) => {
        if (!active) return;
        setSavedPlaces(rows);
        if (rows.length === 0) setShowManualForm(true);
      })
      .catch(() => { if (active) setShowManualForm(true); })
      .finally(() => { if (active) setSavedLoading(false); });
    return () => { active = false; };
  }, [state.zipcode]);

  useEffect(() => {
    const query = street.trim();
    const selectedStreet = selectedSuggestionStreet?.trim() ?? "";
    if (!showManualForm || !autocompleteConfigured || query.length < 4 || choosingSuggestion || (selectedStreet && query === selectedStreet)) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }

    setSuggestions([]);
    setSuggestionStatus("idle");
    setSuggestionsLoading(false);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSuggestionsLoading(true);
      void supabase.functions.invoke("address-autocomplete", {
        body: { action: "suggest", query, zip: zip || state.zipcode },
      }).then(({ data, error: fnError }) => {
        if (cancelled) return;
        if (fnError) {
          setSuggestions([]);
          setSuggestionStatus("unavailable");
          return;
        }
        const result = data as AddressSuggestionResponse | null;
        if (result?.configured === false) {
          setAutocompleteConfigured(false);
          setSuggestionStatus("unavailable");
          setSuggestions([]);
          return;
        }
        const rows = Array.isArray(result?.suggestions) ? result.suggestions : [];
        setSuggestions(rows);
        setSuggestionStatus(result?.error ? "unavailable" : rows.length ? "idle" : "empty");
      }).catch(() => {
        if (!cancelled) { setSuggestions([]); setSuggestionStatus("unavailable"); }
      }).finally(() => {
        if (!cancelled) setSuggestionsLoading(false);
      });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [street, showManualForm, autocompleteConfigured, choosingSuggestion, selectedSuggestionStreet, state.zipcode, zip]);

  const isFormComplete = useMemo(() => Boolean(street.trim() && city.trim() && region.trim() && /^\d{5}(?:-\d{4})?$/.test(zip.trim())), [street, city, region, zip]);

  function useSavedPlace(place: BookingServiceAddress) {
    update({
      zipcode: place.zip.slice(0, 5),
      serviceAddress: {
        street: place.street,
        unit: place.unit ?? "",
        city: place.city,
        state: place.state,
        zip: place.zip,
        formatted: place.formattedAddress,
        lat: place.lat,
        lng: place.lng,
        verified: true,
      },
    });
    onNext();
  }

  async function useSuggestion(suggestion: AddressSuggestion) {
    setChoosingSuggestion(true);
    setSuggestionStatus("idle");
    setSuggestions([]);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("address-autocomplete", {
        body: { action: "details", placeId: suggestion.placeId },
      });
      if (fnError) throw fnError;
      const result = data as AddressDetailsResponse | null;
      if (!result?.street || !result.city || !result.state || !result.zip) {
        throw new Error("We couldn't fill that address. Please enter it below.");
      }
      setStreet(result.street);
      setSelectedSuggestionStreet(result.street.trim());
      setCity(result.city);
      setRegion(result.state.toUpperCase());
      setZip(result.zip);
      setSuggestions([]);
    } catch (err) {
      setSelectedSuggestionStreet(null);
      setError(err instanceof Error ? err.message : "We couldn't fill that address.");
    } finally {
      setChoosingSuggestion(false);
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isFormComplete || loading) return;
    setLoading(true);
    setError(null);
    try {
      const nextZip = zip.trim().slice(0, 5);
      const changed = nextZip !== state.zipcode;
      let providerId = state.requestedProviderId;
      let providerName = state.requestedProviderName;
      if (changed) {
        const status = await getCustomerActivationStatus(nextZip, Boolean(relationship));
        if (status.reason === "unknown") throw new Error("We couldn't check availability for this ZIP. Try again.");
        if (!status.serviceable) throw new Error("Cleanr is not serving this ZIP yet.");
        if (!status.bookingEnabled) throw new Error("Cleanr serves this area, but booking is not open here yet.");
        if (providerId && !relationship) {
          const providers = await listMarketplaceProvidersForZip(nextZip, 50);
          if (!providers.some(p => p.id === providerId)) throw new Error("Your selected CSP does not cover this ZIP. Go back to choose another CSP or let Cleanr match you.");
        }
      }
      const { data, error: fnError } = await supabase.functions.invoke("geocode-service-address", {
        body: { street: street.trim(), unit: unit.trim() || null, city: city.trim(), state: region.trim().toUpperCase(), zip: zip.trim() },
      });
      if (fnError) throw fnError;
      const result = data as GeocodeResponse | null;
      if (!result?.verified || typeof result.lat !== "number" || typeof result.lng !== "number") {
        if (result?.error === "address_not_verified") throw new Error("We couldn't verify that street address. Check it and try again.");
        if (result?.error === "address_zip_mismatch") throw new Error("That address does not match the ZIP you entered.");
        throw new Error("We couldn't verify the service address right now. Please try again.");
      }
      if ((result.zip ?? zip).trim().slice(0, 5) !== nextZip) throw new Error("That address does not match the ZIP you entered.");
      update({
        zipcode: nextZip,
        requestedProviderId: providerId,
        requestedProviderName: providerName,
        ...(changed ? { date: null, time: null } : {}),
        serviceAddress: {
          street: result.street ?? street.trim(), unit: result.unit ?? unit.trim(), city: result.city ?? city.trim(), state: result.state ?? region.trim().toUpperCase(), zip: result.zip ?? zip.trim(),
          formatted: result.formatted ?? `${street.trim()}${unit.trim() ? `, ${unit.trim()}` : ""}, ${city.trim()}, ${region.trim().toUpperCase()} ${zip.trim()}`,
          lat: result.lat, lng: result.lng, verified: true,
        },
      });
      onNext();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't verify the service address.");
    } finally {
      setLoading(false);
    }
  };

  const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-base text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0000FE]";
  const labelClass = "mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500";

  return (
    <div className="space-y-5">
      {!savedLoading && savedPlaces.length > 0 ? (
        <section>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Saved places</p>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {savedPlaces.map((place, index) => (
              <button
                key={place.id}
                type="button"
                onClick={() => useSavedPlace(place)}
                className={`flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left ${index > 0 ? "border-t border-slate-200" : ""}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{place.label}</p>
                    {place.isDefault ? <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#027A48]"><CheckCircle2 className="h-3 w-3" /> Default</span> : null}
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-600">{place.street}{place.unit ? `, Unit ${place.unit}` : ""}</p>
                  <p className="text-[11px] text-slate-500">{place.city}, {place.state} {place.zip}</p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-[#166534]">Use</span>
              </button>
            ))}
          </div>
          {!showManualForm ? <button type="button" onClick={() => setShowManualForm(true)} className="mt-3 w-full py-2 text-sm font-semibold text-slate-600">Use a different address</button> : null}
        </section>
      ) : null}

      {showManualForm ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          {savedPlaces.length > 0 ? <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">New address</p> : null}
          <div className="space-y-3">
            <div className="relative">
              <label className="block">
                <span className={labelClass}>Street address</span>
                <input
                  type="text"
                  autoComplete="street-address"
                  value={street}
                  onChange={(e) => {
                    setStreet(e.target.value);
                    setSelectedSuggestionStreet(null);
                    setSuggestionStatus(autocompleteConfigured ? "idle" : "unavailable");
                    setError(null);
                  }}
                  placeholder="Start typing your address"
                  className={inputClass}
                  aria-autocomplete="list"
                  aria-expanded={suggestions.length > 0}
                />
              </label>
              {suggestionsLoading ? <span className="absolute right-3 top-9 text-[11px] text-slate-400">Searching…</span> : null}
              {!suggestionsLoading && !choosingSuggestion && suggestionStatus !== "idle" && street.trim().length >= 4 ? (
                <p role="status" className="mt-2 text-xs leading-5 text-slate-600">{suggestionStatus === "unavailable" ? "Address suggestions are unavailable right now. Enter your full address below; we’ll still verify it before booking." : "No address matches found. Try a different street spelling or enter your full address below."}</p>
              ) : null}
              {suggestions.length > 0 ? (
                <div className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm" role="listbox">
                  {suggestions.map((suggestion, index) => (
                    <button
                      key={suggestion.placeId}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void useSuggestion(suggestion)}
                      className={`flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-slate-50 ${index > 0 ? "border-t border-slate-100" : ""}`}
                      role="option"
                    >
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{suggestion.mainText}</span>
                        {suggestion.secondaryText ? <span className="mt-0.5 block truncate text-xs text-slate-500">{suggestion.secondaryText}</span> : null}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <label className="block"><span className={labelClass}>Apartment / unit <span className="normal-case tracking-normal text-slate-400">(optional)</span></span><input type="text" autoComplete="address-line2" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit 4B" className={inputClass} /></label>
            <div className="grid grid-cols-5 gap-2">
              <label className="col-span-3 block"><span className={labelClass}>City</span><input type="text" autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} /></label>
              <label className="col-span-2 block"><span className={labelClass}>State</span><input type="text" autoComplete="address-level1" value={region} maxLength={2} onChange={(e) => setRegion(e.target.value.toUpperCase())} className={inputClass} /></label>
            </div>
            <label className="block"><span className={labelClass}>ZIP code</span><input type="text" inputMode="numeric" autoComplete="postal-code" value={zip} onChange={(e) => setZip(e.target.value.replace(/[^0-9-]/g, "").slice(0, 10))} className={inputClass} /></label>
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button type="submit" disabled={!isFormComplete || loading || choosingSuggestion} loading={loading || choosingSuggestion} variant="primaryBlue" size="lg" fullWidth>{choosingSuggestion ? "Filling address…" : loading ? "Checking address…" : "Use this address"}</Button>
          <p className="text-center text-[10px] leading-4 text-slate-400">Start typing to find your address. We still verify the exact address before booking.</p>
        </form>
      ) : savedLoading ? <p className="py-4 text-sm text-slate-500">Loading saved places…</p> : null}
    </div>
  );
}
