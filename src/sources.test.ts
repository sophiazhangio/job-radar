import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalUrl, dedupe } from "./sources.ts";

test("the same posting's links all normalize to one", () => {
  const raydar = "https://apply.workable.com/raydar/j/EF9BC1EC32";
  for (const u of [raydar + "/apply", raydar + "/", raydar + "/apply?src=Linkedin", raydar + "#top"]) assert.equal(canonicalUrl(u), raydar);
  assert.equal(canonicalUrl("https://https://careers.example.com/jobs/1?lang=en-us&iis=Job+Board"), "https://careers.example.com/jobs/1");
  assert.equal(canonicalUrl("https://jobs.ashbyhq.com/runpod/abc?utm_source=x"), "https://jobs.ashbyhq.com/runpod/abc");
  // Parameters that identify the posting stay.
  assert.equal(canonicalUrl("https://www.storable.com/careers/?gh_jid=6230578004"), "https://www.storable.com/careers?gh_jid=6230578004");
});

test("a posting on a company board and a new-grad list is kept once, with the board's text", () => {
  const job = (id: string, url: string, text: string) => ({ id, url, text, company: "Co", title: "Software Engineer", location: "", remote: true, posted: "", pay: "" });
  const r = dedupe([
    job("https://job-boards.greenhouse.io/co/jobs/123456", "https://job-boards.greenhouse.io/co/jobs/123456", "Page text\n\nNew grad role."),
    job("gh:co:123456", "https://boards.greenhouse.io/co/jobs/123456?gh_jid=123456", "Board text"),
    job("gh:co:999999", "https://boards.greenhouse.io/co/jobs/999999?gh_jid=999999", "Other"),
  ]);
  assert.deepEqual(r.map(j => [j.id, j.text]), [["gh:co:999999", "Other"], ["gh:co:123456", "Board text\n\nNew grad role."]].sort((a, b) => Number(a[0] === "gh:co:999999") - Number(b[0] === "gh:co:999999")));
});
