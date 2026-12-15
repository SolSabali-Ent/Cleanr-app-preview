(() => {
  "use strict";
  const button = document.getElementById("confirm");
  const status = document.getElementById("status");
  // Fragment never travels in the initial HTTP request. Keep it only in memory.
  const fields = new URLSearchParams(location.hash.slice(1));
  const values = fields.getAll("t");
  let token = values.length === 1 && [...fields].length === 1 ? values[0] : "";
  history.replaceState(null, "", "/unsubscribe/");
  if (!token || token.length > 1024 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
    status.textContent = "This link is missing or invalid. Please reopen the original email link.";
    return;
  }
  button.disabled = false;
  button.addEventListener("click", async () => {
    if (!token || button.disabled) return;
    button.disabled = true;
    status.textContent = "Confirming your request…";
    try {
      const response = await fetch("https://ggnqubcmojfsiwqedovk.supabase.co/functions/v1/cleanr-optional-unsubscribe", {
        method: "POST", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
        cache: "no-store", signal: AbortSignal.timeout(12000),
        body: new URLSearchParams({"List-Unsubscribe":"One-Click",t:token})
      });
      const result = await response.json();
      if (response.ok && result.status === "unsubscribed") {
        token = "";
        button.hidden = true;
        status.textContent = "You have unsubscribed from optional Cleanr emails.";
      } else if (response.status === 400 && result.status === "invalid") {
        token = "";
        status.textContent = "This link is invalid or has expired. Please contact Cleanr support.";
      } else throw Error("Unconfirmed");
    } catch {
      status.textContent = "We could not confirm your request. Please try again.";
      button.disabled = false;
    }
  });
})();
