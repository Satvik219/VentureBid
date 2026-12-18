# Startup media

The startup editor accepts JPEG, PNG and WebP after a draft exists. A founder selects or drops files, reviews local previews, and starts the upload. Each browser request sends one `image` field in FormData with the browser-generated boundary. The editor sends screenshots sequentially and retains unsent files if a batch fails.

The API checks the bearer session and startup ownership before receiving multipart data. Multer limits the file size and MIME type. Sharp checks the file signature, verifies the decoded format against the declared MIME type, rejects animated images and bounds the decoded pixel count. It auto-orients, resizes and converts accepted images to WebP. Limits default to 3 MiB per logo, 5 MiB per cover or screenshot and six screenshot slots. The backend environment can lower those limits.

Cloudinary uses the credentials read by the backend environment validator. All three settings are required together. The SDK uploads to the authenticated delivery type and checks the returned public ID and HTTPS URL. Postgres stores both values. The API exposes a separate expiring download URL after it checks the startup's visibility or owner. Image sizes are optimized before upload, and legacy records can still be signed using their existing public IDs.

The existing image POST can replace a specific image with `?replace=<imageId>`. A row lock serializes slot assignment and replacement. Postgres commits the new asset reference before the service removes the old provider object. Removal checks the startup's storage namespace. If an upload transaction has an uncertain commit result, cleanup first checks whether its public ID survived. Provider cleanup failures are logged without credentials and may require an operator to remove an orphan. A draft can be deleted if it has no campaigns or documents.

Provider-level tests and live browser tests are recorded in [PROGRESS.md](../PROGRESS.md).
