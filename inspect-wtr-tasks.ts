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
  console.log("Full json keys:", Object.keys(json));
  console.log("Data keys:", Object.keys(json.data || {}));
  console.log("Data.data keys:", Object.keys(json.data?.data || {}));
  console.log("Tasks:", JSON.stringify(json.tasks, null, 2));
  console.log("Data.data structure:", JSON.stringify(json.data?.data, null, 2).slice(0, 1000));
}
run();
