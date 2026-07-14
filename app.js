const myIpBtn = document.getElementById("myIpBtn");
const myIpResult = document.getElementById("myIpResult");
const searchForm = document.getElementById("searchForm");
const searchResult = document.getElementById("searchResult");

const RIPE_BASE = "https://stat.ripe.net/data";

myIpBtn.addEventListener("click", async () => {
  setMessage(myIpResult, "Loading your public IP...");
  try {
    const ipData = await fetchJson("https://api.ipify.org?format=json");
    setMessage(
      myIpResult,
      `Your public IP is ${ipData.ip}. Loading details...`,
    );
    await runSearch(ipData.ip, myIpResult);
  } catch (error) {
    setError(myIpResult, error.message);
  }
});

searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const rawInput = document.getElementById("resourceInput").value.trim();
  if (!rawInput) {
    setError(searchResult, "Please enter an IP, ASN, or prefix/subnet.");
    return;
  }
  await runSearch(rawInput, searchResult);
});

async function runSearch(rawInput, targetElement) {
  const parsed = parseResource(rawInput);
  if (!parsed) {
    setError(
      targetElement,
      "Invalid input. Use formats like 8.8.8.8, AS15169, or 1.1.1.0/24.",
    );
    return;
  }

  setMessage(
    targetElement,
    `Searching ${parsed.type.toUpperCase()} details...`,
  );

  try {
    if (parsed.type === "asn") {
      const [overview, whois] = await Promise.all([
        fetchJson(
          `${RIPE_BASE}/as-overview/data.json?resource=${encodeURIComponent(parsed.value)}`,
        ),
        fetchJson(
          `${RIPE_BASE}/whois/data.json?resource=${encodeURIComponent(parsed.value)}`,
        ),
      ]);

      const holder = overview.data?.holder || "N/A";
      const announced = overview.data?.announced ? "Yes" : "No";
      const block = overview.data?.block?.resource || "N/A";
      const whoisMap = flattenWhoisRecords(whois.data?.records || []);

      const rows = [
        ["Query", parsed.value],
        ["Type", "ASN"],
        ["Holder", holder],
        ["Announced", announced],
        ["IANA Block", block],
        ["AS Name", whoisMap.ASName || "N/A"],
        ["Organization", whoisMap.OrgName || "N/A"],
        ["Country", whoisMap.Country || "N/A"],
        ["Registration Date", whoisMap.RegDate || "N/A"],
        ["Source", whoisMap.source || "N/A"],
      ];
      renderRows(targetElement, rows);
      return;
    }

    const [networkInfo, whois] = await Promise.all([
      fetchJson(
        `${RIPE_BASE}/network-info/data.json?resource=${encodeURIComponent(parsed.value)}`,
      ),
      fetchJson(
        `${RIPE_BASE}/whois/data.json?resource=${encodeURIComponent(parsed.value)}`,
      ),
    ]);

    const asns = (networkInfo.data?.asns || []).join(", ") || "N/A";
    const prefix = networkInfo.data?.prefix || "N/A";
    const whoisMap = flattenWhoisRecords(whois.data?.records || []);

    const rows = [
      ["Query", parsed.value],
      ["Type", parsed.type.toUpperCase()],
      ["Resolved Prefix", prefix],
      ["Origin ASN(s)", asns],
      ["CIDR", whoisMap.CIDR || "N/A"],
      ["Net Range", whoisMap.NetRange || "N/A"],
      ["Net Name", whoisMap.NetName || "N/A"],
      ["Net Type", whoisMap.NetType || "N/A"],
      ["Organization", whoisMap.Organization || whoisMap.OrgName || "N/A"],
      ["Country", whoisMap.Country || "N/A"],
      ["Source", whoisMap.source || "N/A"],
    ];
    renderRows(targetElement, rows);
  } catch (error) {
    setError(targetElement, error.message);
  }
}

function parseResource(input) {
  const value = input.trim();
  const upper = value.toUpperCase();

  if (/^AS\d+$/.test(upper)) {
    return { type: "asn", value: upper };
  }

  if (/^\d+$/.test(value)) {
    return { type: "asn", value: `AS${value}` };
  }

  if (isValidCidr(value)) {
    return { type: "prefix", value };
  }

  if (isValidIpv4(value) || isLikelyIpv6(value)) {
    return { type: "ip", value };
  }

  return null;
}

function isValidIpv4(ip) {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return false;
  }

  return parts.every((part) => {
    if (!/^\d+$/.test(part)) {
      return false;
    }
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

function isLikelyIpv6(ip) {
  if (!ip.includes(":")) {
    return false;
  }
  return /^[0-9a-fA-F:]+$/.test(ip);
}

function isValidCidr(value) {
  const [ipPart, maskPart] = value.split("/");
  if (
    !ipPart ||
    !maskPart ||
    value.split("/").length !== 2 ||
    !/^\d+$/.test(maskPart)
  ) {
    return false;
  }

  const mask = Number(maskPart);
  if (isValidIpv4(ipPart)) {
    return mask >= 0 && mask <= 32;
  }
  if (isLikelyIpv6(ipPart)) {
    return mask >= 0 && mask <= 128;
  }
  return false;
}

function flattenWhoisRecords(records) {
  const map = {};
  records.forEach((record) => {
    record.forEach((entry) => {
      if (!map[entry.key] && entry.value) {
        map[entry.key] = entry.value;
      }
    });
  });
  return map;
}

async function fetchJson(url) {
  const response = await fetch(url);
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      extractApiError(body) || `Request failed (${response.status})`;
    throw new Error(message);
  }
  if (body.status && body.status !== "ok") {
    const message = extractApiError(body) || "Upstream API returned an error.";
    throw new Error(message);
  }
  return body;
}

function extractApiError(body) {
  if (!body || !Array.isArray(body.messages)) {
    return "";
  }
  const first = body.messages[0];
  if (Array.isArray(first) && first.length >= 2) {
    return String(first[1]);
  }
  return "";
}

function setMessage(target, message) {
  target.innerHTML = `<p>${escapeHtml(message)}</p>`;
}

function setError(target, message) {
  target.innerHTML = `<p class="error">${escapeHtml(message)}</p>`;
}

function renderRows(target, rows) {
  const htmlRows = rows
    .map(([key, value]) => {
      return `<tr><td>${escapeHtml(key)}</td><td>${escapeHtml(value)}</td></tr>`;
    })
    .join("");

  target.innerHTML = `<table class="kv-table"><tbody>${htmlRows}</tbody></table>`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
