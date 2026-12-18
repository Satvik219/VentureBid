# Ask This Startup

The API stores uploaded PDF metadata in Postgres and publishes a BullMQ ingestion job for documents whose owner consents to AI processing. A separate document worker processes jobs without blocking campaign deadlines. Reconciliation scans pending or abandoned document work. OCR-free PDF.js extraction preserves page numbers. A textless PDF becomes `NEEDS_OCR`. Failed jobs have bounded retry attempts and terminal statuses generate an owner notification record.

Pages are split at nearby line or word boundaries into up to 1,000 characters with 200 characters of overlap by default. Overlap preserves context near a boundary while keeping citations local to a single page. The worker uses small Gemini embedding batches, validates dimension and writes chunks plus model metadata in a single transaction. Reprocessing replaces the document's complete chunk set. Postgres verifies each vector's dimension and maintains a full-text index, a default-dimension vector index and filters by document and embedding model. The retrieval query uses exact cosine ranking within the authorized candidate set.

Keyword retrieval uses PostgreSQL full-text search. Semantic retrieval uses cosine distance from a Gemini query vector. Both join current document and access rows before ranking, require a ready and consented document and enforce the term-sheet recipient restriction. Reciprocal rank fusion adds `1 / (k + rank)` for each list with `k=60` by default. The combined list keeps at most six chunks for answer generation.

Gemini receives only the scoped candidates and a short window of the user's currently authorized prior questions. Uploaded text is treated as untrusted evidence. The model has no action tools and receives no credentials, application prompts beyond its own task instructions, or hidden campaign fields. It is asked to distinguish projections, historical results, and founder reports. Zod validates the response. The API verifies that every cited ID belongs to the supplied evidence and that the supplied quote exists within its chunk. It checks numerical claims against cited figures and resolves document names and page numbers from Postgres. A valid quote still leaves the interpretation open to error.

A final transaction rechecks every source used by the model before committing an answer. History is bounded when fetched and hides entries if a supporting document loses authorization. Citations go through the same authorized PDF endpoint as the Data Room.

## Configuration and reindexing

Set `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL` and `EMBEDDING_DIMENSION`. Verify the provider returns the configured dimension before indexing. Use a worker alongside the API. If the embedding model or dimension changes, deploy the matching settings to API and worker, mark consented non-deleted documents `PENDING` while the worker is stopped, and restart it. It will regenerate whole-document chunk sets and exclude incompatible vectors during the rollout. Keep disabled or deleted documents out of the rebuild. The default ANN index applies to 768-dimensional records.

Document chat retries transient Gemini errors and timeouts within a shared 57-second generation budget. Set `GEMINI_CHAT_FALLBACK_MODEL` to use a second Gemini chat model on the last transport attempt. The API rechecks document access before each attempt, and both models use the same structured response and citation validation. Restart the API after changing either chat model. Existing embeddings remain compatible.

If the query embedding is unavailable, chat can retrieve keyword matches from the authorized documents. If Gemini generation remains unavailable or the generated response fails validation, chat shows exact source excerpts with page references and offers a retry. Source excerpts are labeled separately from generated answers and go through the same document-access checks as normal chat history.

Verification results for the live and mocked paths are maintained in [PROGRESS.md](../PROGRESS.md).
