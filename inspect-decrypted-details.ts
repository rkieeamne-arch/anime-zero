async function decryptWtrContent(e: string) {
  if (!e) return e;
  let isArray = false;
  let r = e;
  if (e.startsWith("arr:")) {
    isArray = true;
    r = e.substring(4);
  } else if (e.startsWith("str:")) {
    r = e.substring(4);
  }
  let parts = r.split(":");
  if (parts.length !== 3) throw Error("Invalid encrypted data format");
  let [s, n, a] = parts;
  let iv = Uint8Array.from(Buffer.from(s, 'base64'));
  let tag = Uint8Array.from(Buffer.from(n, 'base64'));
  let data = Uint8Array.from(Buffer.from(a, 'base64'));
  let combined = new Uint8Array(data.length + tag.length);
  combined.set(data);
  combined.set(tag, data.length);
  
  let keyBytes = new TextEncoder().encode("IJAFUUxjM25hyzL2AZrn0wl7cESED6Ru".slice(0, 32));
  let key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
  let decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, combined);
  let decoded = new TextDecoder().decode(decrypted);
  if (isArray) return JSON.parse(decoded);
  return decoded;
}

async function run() {
  const payload = {
    translate: "webplus",
    language: "en",
    raw_id: 94119,
    chapter_no: 1,
    retry: false,
    force_retry: false
  };

  const res = await fetch('https://wtr-lab.com/api/reader/get', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': 'https://wtr-lab.com/en/novel/94119/after-cutting-ties-five-stunning-biological-sisters-wept/chapter-1?service=webplus'
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  const rawBody = json?.data?.data?.body;
  if (rawBody) {
    const decrypted = await decryptWtrContent(rawBody);
    console.log("Decrypted items (first 10):", JSON.stringify(decrypted.slice(0, 10), null, 2));
  }
}
run();
