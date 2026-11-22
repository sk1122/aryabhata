import { expect, test } from "bun:test"
import { permissionPresentation } from "../../src/util/permission"

test("preserves permission roots and self-contained metadata", () => {
  expect(permissionPresentation({ action: "external_directory", resources: ["/*"] }).title).toBe(
    "Access external directory /",
  )
  expect(permissionPresentation({ action: "external_directory", resources: ["C:/*"] }).title).toBe(
    "Access external directory C:/",
  )
  expect(
    permissionPresentation({ action: "webfetch", resources: [], metadata: { url: "https://example.com" } }),
  ).toMatchObject({
    title: "WebFetch https://example.com",
    lines: ["URL: https://example.com"],
  })
  expect(permissionPresentation({ action: "websearch", resources: [], metadata: { query: "releases" } })).toMatchObject(
    {
      title: 'Web Search "releases"',
      lines: ["Query: releases"],
    },
  )
})

// aryabhata: the desk asks before saving a view as a thesis.
test("a thesis request shows the view, its markets, claims and what it rests on", () => {
  expect(
    permissionPresentation({
      action: "thesis",
      resources: ["Ceasefire markets are complacent"],
      metadata: {
        title: "Ceasefire markets are complacent",
        statement: "A renewed Israel–US air campaign is under-priced.",
        markets: ["ISRL-X-IRAN-NOV26.Y"],
        claims: ["Netanyahu is pressing Washington to join"],
        links: ["US strikes on Iran lowers Israel × Iran ceasefire by Nov 30?"],
        kill: "Two more weeks without strikes",
      },
    }),
  ).toEqual({
    icon: "◆",
    title: "Save thesis “Ceasefire markets are complacent”",
    lines: [
      "A renewed Israel–US air campaign is under-priced.",
      "",
      "Markets: ISRL-X-IRAN-NOV26.Y",
      "",
      "Claims:",
      "  • Netanyahu is pressing Washington to join",
      "",
      "Rests on:",
      "  → US strikes on Iran lowers Israel × Iran ceasefire by Nov 30?",
      "",
      "Wrong if: Two more weeks without strikes",
    ],
  })
})
