# Data room access and storage

Each authenticated account has its own access request for a startup. The founder can approve or reject a pending request and revoke approved access. Approved participants can open documents that the founder shared at that level. Access is evaluated against current Postgres records on every request.

| Visibility            | Who can open the document                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| Founder only          | Startup owner                                                                                           |
| Public approved       | Startup owner, approved participants, and authenticated users while the startup is public and published |
| Approved participants | Startup owner and people with a current approval                                                        |
| Private term sheet    | Startup owner and the single selected participant while that participant has current approval           |

The API checks ownership before reading an upload and validates the MIME type, PDF extension, file signature, structure, size, page count and per-startup count. A private Cloudinary raw asset uses authenticated delivery. The backend alone creates a short-lived signed provider URL, proxies the PDF, and rechecks access before returning its bytes. Browser access uses a bearer-authenticated fetch and a temporary blob URL. A plain asset URL is never returned. Private PDFs are never served through an unsigned fallback.

Uploaders select a visibility level and can separately consent to Gemini processing of authorized excerpts. Passwords, API keys, bank details, home addresses, tax identifiers, customer personal data and confidential source code should be removed before a document is submitted. Documents received as approvals are still untrusted input.

Deletion immediately hides the document, removes its chunks and removes conversations that used it. The worker removes the provider object with bounded retries and reconciles deferred cleanup. Revocation takes effect for fresh document and chat requests. Previously downloaded copies cannot be recalled. The separate provider URL stays inside the server boundary.

The data room tables enable row-level security without public access policies. The application holds the database connection and implements the above authorization rules. No frontend environment setting holds a Cloudinary, database or Gemini secret.

For remote Postgres connections, configure hostname-verified TLS using the provider CA. The local Supabase runtime was checked with `sslmode=verify-full` and its provider certificate. [Supabase TLS instructions](https://supabase.com/docs/guides/database/psql#connecting-with-ssl)
