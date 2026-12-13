# Crosscheck evaluation

- Corpus: 10 documents, ~9,134 tokens
- Ground-truth contradictions: 15
- Baseline: BM25 chunk retrieval (the retrieval step of a classic RAG pipeline)

## Retrieval baseline

For each planted contradiction, can a chunk-retrieval pipeline surface the *other side*? `one-side` queries with side A and looks for side B; `either` also tries the reverse query.

| chunk size | chunks | k | one-side | either-direction |
| --- | --- | --- | --- | --- |
| 1000 chars | 44 | 3 | 9/15 | 13/15 |
| 1000 chars | 44 | 5 | 10/15 | 15/15 |
| 1000 chars | 44 | 10 | 13/15 | 15/15 |
| 2000 chars | 24 | 3 | 10/15 | 12/15 |
| 2000 chars | 24 | 5 | 10/15 | 15/15 |
| 2000 chars | 24 | 10 | 14/15 | 15/15 |
| 4000 chars | 13 | 3 | 10/15 | 12/15 |
| 4000 chars | 13 | 5 | 10/15 | 15/15 |
| 4000 chars | 13 | 10 | 15/15 | 15/15 |

## Crosscheck (whole corpus in one request)

- Recall: **13/15** (87%)
- Findings returned: 15 (0 unmatched extras)
- Effort: low

| id | topic | found | finding |
| --- | --- | --- | --- |
| GT1 | Liability cap | no | - |
| GT2 | Payment terms | no | - |
| GT3 | Data retention after termination | yes | F-002 |
| GT4 | Security breach notification window | yes | F-001 |
| GT5 | Termination for convenience notice | yes | F-013 |
| GT6 | Subscription term and renewal | yes | F-007 |
| GT7 | SLA credit cap | yes | F-005 |
| GT8 | Uptime commitment | yes | F-004 |
| GT9 | P1 support response time | yes | F-006 |
| GT10 | Cyber liability insurance amount | yes | F-009 |
| GT11 | Subprocessor notice period | yes | F-003 |
| GT12 | Confidentiality survival period | yes | F-015 |
| GT13 | Audit frequency | yes | F-011 |
| GT14 | Ownership of deliverables | yes | F-008 |
| GT15 | Deletion certificate timing | yes | F-012 |
