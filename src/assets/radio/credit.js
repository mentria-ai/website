const DEEDS = {
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/",
  "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
};

function webLink(value) {
  return /^https:\/\//i.test(String(value || "")) ? String(value) : "";
}

export function creditOf(track) {
  const t = track || {};
  const own = t.source === "mentria";
  const line = String(t.credit || "");
  const named = line.indexOf(" - ") > 0 ? line.slice(0, line.indexOf(" - ")) : "";
  const license = String(t.license || "").trim();
  return {
    artist: own ? "Mentria" : String(t.artist || named || "").trim(),
    own,
    license,
    licenseUrl: DEEDS[license] || "",
    sourceUrl: webLink(t.source_url),
  };
}
