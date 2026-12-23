# EDU-01 — Proposed Component Assessment

No package was installed. Versions, licenses and transitive dependencies must be rechecked at approval time.

| Component | License / fit | Resource impact | Recommendation |
| --- | --- | --- | --- |
| React Countdown | MIT; compatible with React 19 | Low | Do not install until Chrono gap is proven. |
| FullCalendar | Standard React package is MIT and supports React 19 | Moderate DOM/data work | Assess only if existing schedule view cannot meet requirements; avoid Premium without license review. |
| PptxGenJS | Permissive ecosystem; export-only candidate | Moderate client/server memory | Candidate for #7 export after artifact test. |
| Slidev / Reveal.js | MIT presentation runtimes | Separate build/runtime surface | Reference only; prefer existing presentation records/export. |
| AnythingLLM | Competing document/RAG application | High service/storage footprint | Do not install; FOUNDRY already owns RAG/documents. |
| Qdrant | External vector service | Persistent service, operations burden | Do not install until SQLite/RAG limits are measured. |
| Anki / AnkiConnect | Anki is AGPLv3; AnkiConnect depends on a user desktop app | External desktop dependency | Do not embed. Consider explicit export/sync adapter only after license/security review. |
| H5P / Moodle | Mixed MIT/GPL components; Moodle is GPL | Heavy PHP/LMS stack | Architecture reference only; do not install. |
| axe-core | MIT accessibility testing library | Low dev/test cost | Recommended assessment candidate for CI, not runtime UI. |
| Mem0 | Memory system overlaps FOUNDRY memory | Service/model/storage cost | Reference only; do not duplicate memory. |
| GPT Researcher | Research workflow overlaps XELIME/AXISTRATUM | Model/network cost | Reference only. |
| ECharts | Apache-2.0 visualization library | Moderate bundle/runtime | Candidate only if Data Manager lacks required charts. |
| Promptfoo | Evaluation framework | Dev-only test cost | Candidate for teacher-contract regression tests. |
| Langfuse | Observability platform | External service/storage/privacy cost | Evaluate only if existing AI execution monitor lacks trace requirements. |

Authoritative license references consulted: [React Countdown](https://github.com/ndresx/react-countdown), [FullCalendar](https://fullcalendar.io/license), [Slidev](https://github.com/slidevjs/slidev), [Anki](https://github.com/ankitects/anki/blob/main/LICENSE), and [H5P](https://h5p.org/licensing). Any production adoption requires a pinned-version and transitive-license review.
