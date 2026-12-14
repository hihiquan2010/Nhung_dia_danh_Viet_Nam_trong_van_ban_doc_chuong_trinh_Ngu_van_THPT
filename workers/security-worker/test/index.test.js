import assert from "node:assert/strict";
import test from "node:test";
import securityWorker from "../src/index.js";

test("adds security headers and preserves the upstream response", async () => {
  const originalFetch = globalThis.fetch;
  const upstreamRequest = new Request("https://diadanhvanhoc.com/community.html");

  try {
    globalThis.fetch = async (request) => {
      assert.equal(request, upstreamRequest);
      return new Response("community", {
        headers: { "X-Origin-Header": "preserved" },
      });
    };

    const response = await securityWorker.fetch(upstreamRequest);

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "community");
    assert.equal(response.headers.get("X-Origin-Header"), "preserved");
    assert.equal(
      response.headers.get("Content-Security-Policy"),
      "base-uri 'self'; object-src 'none'; frame-ancestors 'self'",
    );
    assert.equal(response.headers.get("Permissions-Policy"), "camera=(), geolocation=(), microphone=()");
    assert.equal(
      response.headers.get("Referrer-Policy"),
      "strict-origin-when-cross-origin",
    );
    assert.equal(response.headers.get("Strict-Transport-Security"), "max-age=31536000");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(response.headers.get("X-Frame-Options"), "SAMEORIGIN");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("does not enable HSTS on an HTTP response", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () => new Response(null, { status: 404 });

    const response = await securityWorker.fetch(
      new Request("http://diadanhvanhoc.com/missing"),
    );

    assert.equal(response.status, 404);
    assert.equal(response.headers.get("Strict-Transport-Security"), null);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("redirects old HTML paths to clean place routes", async () => {
  const response = await securityWorker.fetch(
    new Request("https://diadanhvanhoc.com/html/Song_Huong.html"),
  );

  assert.equal(response.status, 301);
  assert.equal(
    response.headers.get("Location"),
    "https://diadanhvanhoc.com/dia-danh/Song_Huong",
  );
});

test("supports place routes whose source filenames contain parentheses", async () => {
  const response = await securityWorker.fetch(
    new Request("https://diadanhvanhoc.com/html/Ha_Noi(khoi11).html"),
  );

  assert.equal(response.status, 301);
  assert.equal(
    response.headers.get("Location"),
    "https://diadanhvanhoc.com/dia-danh/Ha_Noi(khoi11)",
  );
});

test("redirects the legacy game path to the minigame route", async () => {
  const response = await securityWorker.fetch(
    new Request("https://diadanhvanhoc.com/html/game.html?mode=football"),
  );

  assert.equal(response.status, 301);
  assert.equal(
    response.headers.get("Location"),
    "https://diadanhvanhoc.com/minigame?mode=football",
  );
});

test("serves the minigame route with root-relative assets", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async (request) => {
      assert.equal(String(request), "https://diadanhvanhoc.com/html/game.html");
      return new Response(
        '<link href="../css/game.css"><script src="../js/game.js"></script><a href="../index.html">Home</a>',
        { headers: { "Content-Type": "text/html" } },
      );
    };

    const response = await securityWorker.fetch(
      new Request("https://diadanhvanhoc.com/minigame"),
    );
    const body = await response.text();

    assert.equal(response.status, 200);
    assert.match(body, /href="\/css\/game\.css"/);
    assert.match(body, /src="\/js\/game\.js"/);
    assert.match(body, /href="\/index\.html"/);
    assert.equal(
      response.headers.get("Cache-Control"),
      "no-cache, must-revalidate",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("maps clean place routes to the hidden HTML file", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async (request) => {
      assert.equal(
        String(request),
        "https://diadanhvanhoc.com/html/Song_Huong.html",
      );
      return new Response("<html>Hương</html>", {
        headers: { "Content-Type": "text/html" },
      });
    };

    const response = await securityWorker.fetch(
      new Request("https://diadanhvanhoc.com/dia-danh/Song_Huong"),
    );

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "<html>Hương</html>");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rewrites HTML and JavaScript internal page links", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () =>
      new Response(
        '<a href="../html/Song_Huong.html">Sông Hương</a>; const p="./html/Song_Huong.html";',
        { headers: { "Content-Type": "text/javascript" } },
      );

    const response = await securityWorker.fetch(
      new Request("https://diadanhvanhoc.com/js/data.js"),
    );
    const body = await response.text();

    assert.equal(
      body,
      '<a href="/dia-danh/Song_Huong">Sông Hương</a>; const p="/dia-danh/Song_Huong";',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("prevents stale caching of HTML and CSS responses", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async (request) =>
      new Response("asset", {
        headers: {
          "Content-Type": String(request).endsWith(".css")
            ? "text/css"
            : "text/html",
        },
      });

    for (const path of ["/community.html", "/css/community.css"]) {
      const response = await securityWorker.fetch(
        new Request(`https://diadanhvanhoc.com${path}`),
      );
      assert.equal(
        response.headers.get("Cache-Control"),
        "no-cache, must-revalidate",
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rewrites place page assets and local links to absolute paths", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () =>
      new Response(
        '<head><link rel="stylesheet" href="../css/style.css"><script src="./header_footer_fplaces.js"></script></head><body><a href="./Song_Huong.html">Sông Hương</a><img src="../HÌNH NCKH 10-11-12/test.jpg"></body>',
        { headers: { "Content-Type": "text/html" } },
      );

    const response = await securityWorker.fetch(
      new Request("https://diadanhvanhoc.com/dia-danh/Song_Huong"),
    );
    const body = await response.text();

    assert.match(body, /href="\/css\/style\.css"/);
    assert.match(body, /src="\/html\/header_footer_fplaces\.js\?v=studio-nav-sections-20261214"/);
    assert.match(body, /href="\/dia-danh\/Song_Huong"/);
    assert.match(body, /src="\/HÌNH NCKH 10-11-12\/test\.jpg"/);
    assert.equal(
      response.headers.get("Cache-Control"),
      "no-cache, must-revalidate",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rewrites internal HTML links with parenthesized filenames", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () =>
      new Response(
        '<a href="./html/Ha_Noi(khoi11).html">Hà Nội</a>; const page="./html/Ha_Noi(khoi11).html";',
        { headers: { "Content-Type": "text/javascript" } },
      );

    const response = await securityWorker.fetch(
      new Request("https://diadanhvanhoc.com/js/data.js"),
    );
    const body = await response.text();

    assert.equal(
      body,
      '<a href="/dia-danh/Ha_Noi(khoi11)">Hà Nội</a>; const page="/dia-danh/Ha_Noi(khoi11)";',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
