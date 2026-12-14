# Contributing to Goatpedia

Every device is one YAML file in [`entries/`](entries/). Editing Goatpedia means opening a pull request.

## Quick edit (browser)
1. On any article, click **✎ Edit on GitHub**. Or use **+ Add device**, then paste [`templates/entry.yaml`](templates/entry.yaml).
2. Commit to a new branch and open a pull request.
3. CI validates the entry. Fix anything it reports. Once the PR is merged, the site redeploys automatically.

## Local edit
```bash
npm ci
npm run validate   # schema + cross-checks
npm run dev        # build and preview at http://localhost:8080
```

## Rules the validator enforces
- `id` matches the file name, and `category` exists in [`categories.yaml`](categories.yaml).
- `status: full` requires every section: `facts`, `placement`, `howItWorks`, `traffic`, `logs`, `cves`, `detections`, `optimizations`, `references`.
- Each log `sample` must parse in its `format`, using the same parser the site uses ([`site/parse.js`](site/parse.js)):
  - `csv` and `tsv` need `fields` with exactly one name per column.
  - `kv`, `json`, `cef`, `leef` and `xml` take field names from the sample itself. JSON is flattened to dotted paths, e.g. `actor.id`.
  - `text` needs a `pattern`: a JavaScript regex with named groups that matches the sample.
  - `key` and `noise` may only name fields that the parsed sample contains.
- Each log's `sourcetype` must be listed under `sourcetypes`.
- Detections may carry `mitre:` ATT&CK technique ids (`T1110`, `T1059.001`).
- `related` points to existing entries, and CVE ids look like `CVE-YYYY-NNNN`.
- [`coverage/pack-generator.yaml`](coverage/pack-generator.yaml) maps every sourcetype in the Cribl Pack Generator catalog to an entry. That entry must list it under `sourcetypes`.

Full schema: [`schema/entry.schema.json`](schema/entry.schema.json).

## Cribl Stream functions (optional, per optimization)
Add a `stream:` block to an optimization to give the exact Stream functions; see `entries/pan-ngfw.yaml` for an example.
- `log` names the `logs[].type` it works on. The parse step is generated from that log's format, fields or pattern.
- `functions` holds the Cribl function configs (`id`, `filter`, `conf`), written as Stream stores them.
- `serialize: true` writes the event back in its original format.
- Routing advice uses `routes`, and source settings use `note`.
- Add `test` events and an `expect` so `npm run verify:stream` can check the pipeline in Cribl's preview. Expressions must be ES5: no arrow functions, `?.`, `??` or template literals. Write fields with a dash as `__e['Field-Name']`.

## Keeping CVEs current
A scheduled workflow, [CVE watch](.github/workflows/cve-watch.yml), checks CISA KEV twice a day (05:17 and 11:47 UTC; the second run is a backup) and NVD every Monday (`scripts/cve-watch.mjs`).
- **Listed CVEs** get their `kev`, `kevAdded` and `cvss` updated in a pull request from the branch `cve-watch/updates`. The workflow merges it itself once its validation and tests (including the published-data contract) pass, and redeploys; run it by hand with `automerge: false` to review first. If the organisation stops Actions opening pull requests, one `cve-watch-pr` issue links to the branch instead.
- **New device CVEs** come in through the article's `cveWatch`: KEV `vendor` (exactly as CISA spells the vendor) plus a `product` phrase the KEV product name contains, and NVD CPE prefixes (`cpe:2.3:o:paloaltonetworks:pan-os`). Each article with new CVEs gets one `cve-update` issue. Process them with the `process-cve-updates` skill, which drafts `detect` and `avoid` against the article's own logs and asks before writing.
- **KEV additions no article watches** collect in the `cve-digest` issue, as candidates for `scope: traffic` CVEs (a WAF or IDS that sees the attack) or for a new `cveWatch`.
- A CVE you decide not to add — wrong product, or left out because the list is full — goes into `cveWatch.ignore`, so it isn't proposed again. If it belongs in another article, add it there.
- CISA files some components under their platform (an IIS flaw as "Windows"). For those, give the KEV item `in: description`, so the phrase is also matched in the KEV name and description (see `entries/iis.yaml`).
- Articles that are watched show when their CVEs were last checked (`verified/cve-watch.json`).

What gets in. Always: CISA KEV, CVSS 9.0 or higher, and anything on an edge or DMZ device (firewall, VPN, load balancer, mail gateway). Also CVSS 7.0 or higher when it is reachable over the network and shows in the device's logs or traffic. Leave out local-only, denial-of-service-only and low-severity CVEs with nothing to detect. Keep about 6–8 per article, choosing KEV and critical ones first; they are shown newest first; drop the oldest non-KEV ones when a list grows past that.

`cvss` is the CVSS 3.1 base score from NVD (NIST's, or the vendor's where you prefer it); the watch only replaces a score that matches neither. Give each CVE `added:` (the date it went in), `kevAdded:` when it is in KEV, and `advisory:` with the vendor advisory link.

**The published files are a contract.** The site, SE Toolkit and the 360 Workbench app — including versions already released in the Cribl marketplace, which can't be updated with this repo — read `index.json`, `e/<id>.json` and `library.json` from GitHub Pages. Only **add** fields; never rename, remove or change the type of one (`cvss` stays a number, `kev` a boolean). `scripts/contract.test.mjs` checks this on every pull request.

## Content guidelines
- **No real customer data.** Samples must be synthetic. Use documentation IP ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) and fake hostnames and users.
- **Cite the vendor advisory** for CVE versions. If you are unsure, leave `fixed` out rather than guessing.
- `detect` says how a CVE shows up in *this device's logs*. `avoid` lists the signals or controls that prevent it.
- Detections use KQL. Keep the dataset names generic (`dataset="pan_logs"`).
- Give savings as typical ranges, not promises.
