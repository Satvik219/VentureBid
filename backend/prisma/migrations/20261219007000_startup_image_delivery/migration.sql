ALTER TABLE startup_images ADD COLUMN secure_url TEXT;
ALTER TABLE startup_images DROP CONSTRAINT startup_images_slot_check;
ALTER TABLE startup_images ADD CONSTRAINT startup_images_slot_check CHECK (
  (kind IN ('LOGO', 'COVER') AND position = 0)
  OR (kind = 'SCREENSHOT' AND position BETWEEN 0 AND 5)
);
