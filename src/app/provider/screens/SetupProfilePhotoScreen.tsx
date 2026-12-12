import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useProfile } from "@/lib/useProfile";
import { supabase } from "@/lib/supabase";
import { uploadMyProfilePhoto } from "@/lib/profilePhotoApi";
import { CSP_PRIMARY_BUTTON, CSP_TEXT_SECONDARY } from "@/theme/cspTheme";

export default function SetupProfilePhotoScreen() {
  const { profile, refresh } = useProfile();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const back = () => navigate("/csp/dashboard/application", { replace: true });

  async function save() {
    if (!file || !profile || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== profile.id || profile.role !== "csp") {
        throw new Error("Please sign in again to upload your photo.");
      }
      await uploadMyProfilePhoto(file, user.id);
      await refresh();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your photo. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="min-h-screen px-4 py-8 text-white">
      <button type="button" onClick={back} disabled={busy} className="mb-6 text-sm">Back to setup</button>
      <h1 className="text-2xl font-semibold">Profile photo</h1>
      <p className="mt-2 text-sm" style={{ color: CSP_TEXT_SECONDARY }}>Choose a clear photo of yourself. JPG, PNG or WebP, up to 5 MB.</p>
      {profile?.profile_photo_path && <p className="mt-4 text-sm">A profile photo is already saved.</p>}
      <label className="mt-6 block text-sm">
        Choose photo
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(""); }} className="mt-2 block w-full text-sm" />
      </label>
      {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
      <button type="button" disabled={!file || !profile || busy} onClick={() => void save()} className="mt-6 w-full rounded-xl py-3 text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: CSP_PRIMARY_BUTTON }}>{busy ? "Saving…" : "Save photo"}</button>
    </section>
  );
}
