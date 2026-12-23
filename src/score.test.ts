import { test } from "node:test";
import assert from "node:assert/strict";
import { hasWord, score, titleAllowed, whereFits, type Config, type Resume } from "./score.ts";
import { findSkills, useProfile } from "./skills.ts";
import type { Job } from "./sources.ts";

const profile = useProfile("software");
const cfg = { minScore: 0, ...(profile.defaults as object), requireLevel: false, locations: { remoteUS: true, cities: ["long beach"], label: "LA" } } as Config;
const resumeText = "TypeScript React Python SQL Node.js LLMs";
const resume: Resume = { text: resumeText, skills: findSkills(resumeText) };
const job = (o: Partial<Job>): Job => ({ id: "x", company: "Co", title: "Software Engineer I", location: "Remote - US", remote: true, url: "", posted: "", pay: "", text: "", ...o });

test("plain-text rules match from the start of a word", () => {
  assert.ok(!hasWord("veteran of the u.s. military, ground", "itar "));
  assert.ok(hasWord("as defined in the itar, u.s. persons", "itar "));
  assert.ok(hasWord("technical recruiter", "recruit"));
  assert.ok(!hasWord("credit cards", "it "));
});

test("military wording in the equal-opportunity text doesn't drop a job, ITAR does", () => {
  assert.equal(score(job({ text: "Protected veterans of the U.S. military are welcome." }), resume, cfg).dropped, undefined);
  assert.equal(score(job({ text: "A veteran is one who served in a campaign under the laws administered by the Department of Defense." }), resume, cfg).dropped, undefined);
  assert.match(score(job({ text: "Must be a U.S. person under ITAR." }), resume, cfg).dropped ?? "", /itar/);
});

test("title words don't hit inside other words", () => {
  for (const t of ["AI Engineer, Internal Tools", "Software Engineer, Credit Cards", "SWE, New Grad"]) assert.equal(titleAllowed(t, cfg), undefined, t);
  for (const t of ["Business Development Representative - Swedish Speaking", "Software Engineer Intern", "Software Engineering Internship", "Engineer, Internships", "Sr. Software Engineer", "Presales Engineer"]) assert.ok(titleAllowed(t, cfg), t);
});

test("remote location: the part that names a region decides", () => {
  const at = (location: string) => whereFits(job({ location }), cfg);
  for (const l of ["", "Remote", "US - Remote; New York City", "New York, NY (HQ); Remote (Canada); Remote (US)", "San Francisco; Remote; Toronto", "Remote; Albuquerque, New Mexico", "Remote; Atlanta, Georgia", "Remote; Trenton, New Jersey"]) assert.equal(at(l), "Remote US", l);
  for (const l of ["Dubai", "Riyadh", "Remote; London, United Kingdom", "San Francisco, CA; Remote (Canada)", "Delhi, India; Bangalore - Remote", "Remote; Nürnberg, BY, Germany", "Remote; Manila, Philippines"]) assert.equal(at(l), "", l);
});

test("too few recognized skills can't rank as Strong", () => {
  const none = score(job({ text: "New grad role." }), resume, cfg);
  assert.ok(none.score <= 59, String(none.score));
  const two = score(job({ text: "New grad role.\nRequirements\nReact and Python" }), resume, cfg);
  assert.ok(two.score <= 69, String(two.score));
  assert.equal(score(job({ text: "New grad role.\nRequirements\nReact, Python, TypeScript and SQL" }), resume, cfg).label, "Strong");
});

test("engineer titles from other fields are dropped unless the posting names enough software skills", () => {
  assert.match(score(job({ title: "Thermal Engineer I", text: "Python scripting" }), resume, cfg).dropped ?? "", /not clearly/);
  assert.equal(score(job({ title: "Growth Engineer I", text: "React, TypeScript and SQL" }), resume, cfg).dropped, undefined);
});
