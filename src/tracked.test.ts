import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, sheetJobs, sheetCsvUrl, makeLookup, urlKey } from "./tracked.ts";

test("sheetCsvUrl turns an edit link into the CSV export of that tab", () => {
  assert.equal(sheetCsvUrl("https://docs.google.com/spreadsheets/d/abc-123/edit?gid=42#gid=42"),
    "https://docs.google.com/spreadsheets/d/abc-123/export?format=csv&gid=42");
  assert.equal(sheetCsvUrl("https://example.com/x.csv"), "https://example.com/x.csv");
});

test("parseCsv handles quotes, commas and newlines inside cells", () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n'), [["a", "b"], ["x, y", 'say "hi"\nthere']]);
});

test("sheetJobs maps loose headers and normalizes dates and status", () => {
  const rows = parseCsv("Company,Role,Status,Applied,Follow-up,Link\nQuora,Full Stack,Applied,10/30/2026,11/6/2026,https://jobs.ashbyhq.com/quora/5494e6a1-a973-46af-b9f3-57208eb91b52\n,,,,,\n");
  const jobs = sheetJobs(rows);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0], { company: "Quora", role: "Full Stack", url: "https://jobs.ashbyhq.com/quora/5494e6a1-a973-46af-b9f3-57208eb91b52", status: "applied", applied: "2026-10-30", followUp: "2026-11-06" });
  const t = makeLookup(jobs)({ url: "https://jobs.ashbyhq.com/quora/5494e6a1-a973-46af-b9f3-57208eb91b52?src=x", company: "Other", title: "x" } as any);
  assert.equal(t?.status, "applied");
});

test("sheetJobs skips a summary line above the header", () => {
  const jobs = sheetJobs(parseCsv(",Applied 3 · Waiting 3\nCompany,Role,Status\nQuora,Full Stack,applied\n"));
  assert.deepEqual(jobs.map(j => j.company + ":" + j.status), ["Quora:applied"]);
});

const row = (o: object) => ({ company: "Acme", role: "Engineer", url: "", status: "applied", applied: "2026-12-22", followUp: "", ...o });
const posting = (o: object) => ({ company: "Acme", title: "Engineer", url: "", ...o }) as any;

test("a tracked posting is found under any form of its link", () => {
  const url = "https://apply.workable.com/weekday-1/j/F7299B70B0";
  for (const a of [url, url + "?autofill"]) for (const b of [url + "/apply", url + "/", "https://apply.workable.com/j/F7299B70B0"])
    assert.ok(makeLookup([row({ company: "Weekday-1", url: a })])(posting({ company: "Weekday AI", url: b })), `${a} = ${b}`);
  assert.equal(urlKey("https://jobs.lever.co/x/ae4ee26f-6b97-4e15-9072-433d92a82798/apply"), urlKey("https://jobs.lever.co/x/ae4ee26f-6b97-4e15-9072-433d92a82798"));
  assert.equal(urlKey("https://careers.x.com/jobs/49874/apply?from=mail"), urlKey("https://www.careers.x.com/jobs/49874"));
  assert.notEqual(urlKey("https://x.com/careers?id=12"), urlKey("https://x.com/careers?id=13"));
});

test("a title that differs only in parentheses is another posting, unless the row has no link", () => {
  const other = posting({ title: "Engineer - Remote", url: "https://jobs.ashbyhq.com/acme/491c3062-8aae-425f-bcc7-9451ff180997" });
  const mine = { role: "Engineer (New Grad) - Remote" };
  assert.equal(makeLookup([row({ ...mine, url: "https://jobs.ashbyhq.com/acme/3d182b7f-482e-45b2-8668-f04f0b5fda8e" })])(other), undefined);
  assert.ok(makeLookup([row(mine)])(other));
});

test("a posting entered twice shows the row applied to last", () => {
  const url = "https://jobs.lever.co/x/ae4ee26f-6b97-4e15-9072-433d92a82798";
  const rows = [row({ url, status: "interview", applied: "2026-12-23" }), row({ url, status: "rejected", applied: "2026-10-01" })];
  assert.equal(makeLookup(rows)(posting({ url }))?.status, "interview");
});
