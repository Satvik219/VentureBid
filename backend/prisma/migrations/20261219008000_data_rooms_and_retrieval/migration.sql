BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;
SET LOCAL search_path = public, extensions;

CREATE TYPE "DocumentVisibility" AS ENUM ('OWNER_ONLY', 'PUBLIC_APPROVED', 'AUTHORIZED_PARTICIPANTS');
CREATE TYPE "DocumentStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED', 'NEEDS_OCR');
CREATE TYPE "DocumentType" AS ENUM ('PITCH_DECK', 'BUSINESS_PLAN', 'FINANCIAL_REPORT', 'FINANCIAL_PROJECTION', 'MARKET_RESEARCH', 'TECHNICAL_DOCUMENTATION', 'ARCHITECTURE', 'PRODUCT_ROADMAP', 'DEPLOYMENT_GUIDE', 'SOFTWARE_LICENSE', 'OWNERSHIP_DECLARATION', 'TERM_SHEET');
CREATE TYPE "DataRoomAccessStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

CREATE TABLE startup_documents (
  id UUID PRIMARY KEY,
  startup_id UUID NOT NULL REFERENCES startups(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  uploader_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  restricted_user_id UUID REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  name VARCHAR(160) NOT NULL,
  type "DocumentType" NOT NULL,
  visibility "DocumentVisibility" NOT NULL,
  status "DocumentStatus" NOT NULL DEFAULT 'PENDING',
  allow_ai BOOLEAN NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  content_hash CHAR(64) NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  processing_token UUID,
  error_code TEXT,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  deleted_at TIMESTAMPTZ(3),
  UNIQUE(startup_id, content_hash),
  CHECK (
    (type = 'TERM_SHEET' AND visibility = 'AUTHORIZED_PARTICIPANTS' AND restricted_user_id IS NOT NULL)
    OR (type <> 'TERM_SHEET' AND restricted_user_id IS NULL)
  )
);

CREATE TABLE data_room_access (
  id UUID PRIMARY KEY,
  startup_id UUID NOT NULL REFERENCES startups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  status "DataRoomAccessStatus" NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  UNIQUE(startup_id, user_id)
);

CREATE TABLE document_chunks (
  id UUID PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES startup_documents(id) ON DELETE CASCADE ON UPDATE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number > 0),
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  content TEXT NOT NULL,
  embedding_model TEXT NOT NULL,
  embedding_dimension INTEGER NOT NULL CHECK (embedding_dimension BETWEEN 1 AND 3072),
  embedding vector NOT NULL CHECK (vector_dims(embedding) = embedding_dimension),
  search_document TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple',content)) STORED,
  UNIQUE (document_id,page_number,chunk_index)
);

CREATE TABLE data_room_chats (
  id UUID PRIMARY KEY,
  startup_id UUID NOT NULL REFERENCES startups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  question VARCHAR(1500) NOT NULL,
  result JSONB NOT NULL,
  context_document_ids UUID[] NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX startup_documents_startup_id_status_idx ON startup_documents(startup_id,status);
CREATE INDEX startup_documents_status_updated_at_idx ON startup_documents(status,updated_at);
CREATE INDEX document_chunks_document_id_embedding_model_embedding_dimension_idx ON document_chunks(document_id,embedding_model,embedding_dimension);
CREATE INDEX document_chunks_search_idx ON document_chunks USING gin(search_document);
CREATE INDEX document_chunks_vector_768_idx ON document_chunks USING hnsw ((embedding::vector(768)) vector_cosine_ops) WHERE embedding_dimension = 768;
CREATE INDEX data_room_chats_startup_id_user_id_created_at_idx ON data_room_chats(startup_id,user_id,created_at DESC);
CREATE INDEX data_room_chats_source_idx ON data_room_chats USING gin(context_document_ids);

-- User-facing DB roles ko direct access nahi milta; Express authoritative rules enforce karta hai.
ALTER TABLE startup_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_room_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_room_chats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON startup_documents, data_room_access, document_chunks, data_room_chats FROM PUBLIC;
COMMIT;
