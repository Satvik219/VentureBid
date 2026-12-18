SET search_path TO public, extensions;
CREATE TABLE startup_search_embeddings (
  startup_id UUID PRIMARY KEY REFERENCES startups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  model TEXT NOT NULL,
  dimension INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,
  embedding vector NOT NULL,
  CHECK (vector_dims(embedding) = dimension)
);
ALTER TABLE startup_search_embeddings ENABLE ROW LEVEL SECURITY;
